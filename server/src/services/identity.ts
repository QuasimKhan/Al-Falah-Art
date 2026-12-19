import type { ISiteSettings } from '../models/SiteSettings';
export function identity(settings: ISiteSettings) {
    const { shopName, shopPhone, shopLogoUrl, ownerName, shopAddress, shopEmail, gstNumber, tagline } = settings;
    return { shopName, shopPhone, shopLogoUrl, ownerName, shopAddress, shopEmail, gstNumber, tagline };
}
