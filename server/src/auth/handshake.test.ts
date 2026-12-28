import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Types } from 'mongoose';
import cookieParser from 'cookie-parser';
import express from 'express';
import passport from 'passport';
import { requestDiagnostics } from '../middlewares/requestDiagnostics';
import { errorHandler } from '../middlewares/errorHandler';

// Isolate settings before importing the configured router. No DB connection,
// external redirects or real OAuth exchanges are allowed in this process.
test('localhost callback, missing nonce, return context, protected writes and logout through Express', async t => {
    const app = express();
    const listener = app.listen(0,'127.0.0.1');
    t.after(() => { listener.close(); });
    await once(listener,'listening');
    const address = listener.address();
    assert.ok(address && typeof address !== 'string');
    const origin = 'http://localhost:'+address.port;
    const client = 'http://localhost:5173';
    const original = process.env;
    process.env = {...original,NODE_ENV:'test',ENV_FILE:'/dev/null',CLIENT_URL:client,PUBLIC_API_ORIGIN:origin,
        GOOGLE_CLIENT_ID:'fixture',GOOGLE_CLIENT_SECRET:'fixture',OAUTH_SESSION_SECRET:'a'.repeat(48),
        GOOGLE_CALLBACK_URL:origin+'/api/v1/auth/google/callback'};
    t.after(() => { process.env = original; });
    const { default: router } = await import('../routes/authRoutes');
    const { OAuthAttempt } = await import('./oauthAttempts');
    const { default: User } = await import('../models/User');
    const { default: Allowlist } = await import('../models/AdminAllowlist');
    const { requireUser,requireCsrf } = await import('../middlewares/authMiddleware');
    const actor = new User({ _id:new Types.ObjectId(),role:'customer',email:'member@example.test',isActive:true });
    const attempts = new Map<string, { _id:string;returnTo:string;expiresAt:Date }>();
    t.mock.method(OAuthAttempt,'create',async (row:{ _id:string;returnTo:string;expiresAt:Date }) =>
        attempts.set(row._id,row));
    t.mock.method(OAuthAttempt,'findOneAndDelete',async (filter:{_id:string;expiresAt:{$gt:Date}}) => {
        const row = attempts.get(filter._id);
        if (!row || row.expiresAt <= filter.expiresAt.$gt) return null;
        attempts.delete(filter._id);
        return row;
    });
    t.mock.method(User,'findById',async () => actor);
    t.mock.method(Allowlist,'findOne',() => ({lean:() => ({isActive:actor.role==='admin'})}));
    // Keep Passport's normal dispatch but replace the provider boundary.
    passport.use('google',{name:'google', authenticate(this:passport.StrategyCreated<passport.Strategy>,req:express.Request,opts:{state:string}) {
        if (opts.state) return this.redirect('https://identity.example.test/?state='+opts.state);
        if (req.query.code === 'fixture') return this.success(actor);
        this.fail('Declined');
    }});
    const lines:string[] = [];
    app.use(requestDiagnostics(true,line => lines.push(line)));
    app.use(cookieParser(),passport.initialize());
    app.use('/api/v1/auth',router);
    app.post('/write',requireUser,requireCsrf,(_req,res) => res.sendStatus(204));
    app.use(errorHandler);
    const cookies = new Map<string,string>();
    async function request(path:string, status:number, options:{omit?:boolean;post?:boolean;csrf?:string}={}) {
        const headers:Record<string,string> = {origin:client};
        if (!options.omit) headers.cookie = [...cookies].map(([key,val]) => key+'='+val).join('; ');
        if (options.csrf) headers['x-csrf-token'] = options.csrf;
        const res = await fetch(origin+path,{redirect:'manual',headers,method:options.post?'POST':'GET'});
        assert.equal(res.status,status);
        assert.match(res.headers.get('cache-control') ?? '',/no-store/);
        assert.ok(lines.some(line => JSON.parse(line).requestId === res.headers.get('x-request-id')));
        for (const line of res.headers.getSetCookie()) {
            const [name,value] = line.split(';')[0].split('=');
            if (value) {
                assert.match(line,/SameSite=Lax/i);
                assert.doesNotMatch(line,/; Secure/i);
                if (name !== 'al-falah.csrf') assert.match(line,/HttpOnly/i);
                cookies.set(name,value);
            } else cookies.delete(name);
        }
        return res;
    }
    const auth = '/api/v1/auth/';
    const start = async (path:string) => new URL((await request(auth+'google?returnTo='+encodeURIComponent(path),302))
        .headers.get('location')!).searchParams.get('state')!;
    const finish = async (state:string,omit=false,decline=false) => {
        const url = auth+'google/callback?state='+state+(decline?'&error=access_denied':'&code=fixture');
        return new URL((await request(url,302,{omit})).headers.get('location')!);
    };
    await request(auth+'me',401);
    const account = await start('/account/orders');
    const declined = await start('/enquiry');
    assert.equal((await finish(declined,false,true)).searchParams.get('auth'),'failed');
    assert.equal((await finish(account,true)).searchParams.get('auth'),'expired');
    assert.equal(cookies.has('jwt'),false);
    assert.equal((await finish(account)).href,client+'/account/orders?auth=signed-in');
    assert.equal((await finish(account)).searchParams.get('auth'),'expired');
    const me = await (await request(auth+'me',200)).json();
    await request(auth+'me',401,{omit:true});
    await request('/write',403,{post:true});
    const valid = {post:true,csrf:me.data.csrfToken};
    await request('/write',204,valid);
    await request(auth+'logout',403,{post:true});
    await request(auth+'logout',200,valid);
    assert.equal(cookies.size,0);
    await request(auth+'me',401);
    actor.role = 'admin';
    const staff = await finish(await start('/admin/catalog?tab=stock'));
    assert.equal(staff.pathname,'/admin/catalog');
    assert.equal(staff.searchParams.get('tab'),'stock');
    assert.equal(staff.searchParams.get('auth'),'signed-in');
    assert.equal(attempts.size,0);
    assert.doesNotMatch(lines.join(''),/state=|code=fixture|csrfToken|member@example/);
});
