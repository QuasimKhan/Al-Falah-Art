import passport from 'passport';
import { Strategy as GoogleStrategy, Profile } from 'passport-google-oauth20';
import AdminAllowlist from '../models/AdminAllowlist';
import User from '../models/User';
import { serverEnvironment } from '../config/env';
import { isAllowlistedEmail, normalizeEmail } from './authService';

export const googleOAuthConfigured = Boolean(
    serverEnvironment.GOOGLE_CLIENT_ID &&
    serverEnvironment.GOOGLE_CLIENT_SECRET &&
    serverEnvironment.GOOGLE_CALLBACK_URL,
);

export async function isAdminAllowlisted(email: string): Promise<boolean> {
    const normalizedEmail = normalizeEmail(email);
    const storedEntry = await AdminAllowlist.findOne({ email: normalizedEmail }).lean();
    if (storedEntry) return storedEntry.isActive;
    return isAllowlistedEmail(normalizedEmail, serverEnvironment.adminEmails);
}

async function verifyGoogleProfile(profile: Profile, done: (error: Error | null, user?: Express.User | false) => void) {
    try {
        const rawEmail = profile.emails?.[0]?.value;
        const email = rawEmail ? normalizeEmail(rawEmail) : '';
        const profileJson = profile._json as { email_verified?: boolean } | undefined;
        const emailVerified = profileJson?.email_verified === true || profile.emails?.[0]?.verified === true;

        if (!profile.id || !email || !emailVerified) {
            return done(new Error('Google did not provide a verified email identity'));
        }

        const allowlisted = await isAdminAllowlisted(email);
        let user = await User.findOne({ googleSubject: profile.id });

        if (!user) {
            const existingEmail = await User.findOne({ email });
            if (existingEmail) {
                return done(new Error('Google identity does not match the existing account'));
            }

            user = await User.create({
                googleSubject: profile.id,
                email,
                emailVerified: true,
                name: profile.displayName || email,
                pictureUrl: profile.photos?.[0]?.value,
                role: allowlisted ? 'admin' : 'customer',
                lastLoginAt: new Date(),
            });
        } else {
            user.email = email;
            user.emailVerified = true;
            user.name = profile.displayName || email;
            user.pictureUrl = profile.photos?.[0]?.value;
            user.role = allowlisted ? 'admin' : 'customer';
            user.lastLoginAt = new Date();
            await user.save();
        }

        if (!user.isActive) return done(null, false);
        return done(null, user);
    } catch (error) {
        return done(error instanceof Error ? error : new Error('Google sign-in failed'));
    }
}

if (googleOAuthConfigured) {
    passport.use('google', new GoogleStrategy({
        clientID: serverEnvironment.GOOGLE_CLIENT_ID!,
        clientSecret: serverEnvironment.GOOGLE_CLIENT_SECRET!,
        callbackURL: serverEnvironment.GOOGLE_CALLBACK_URL!,
        scope: ['profile', 'email'],
    }, (_accessToken, _refreshToken, profile, done) => {
        void verifyGoogleProfile(profile, done);
    }));
}

export default passport;
