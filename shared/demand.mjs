// Never retain arbitrary customer input. Only product vocabulary can leave the browser.
const words = new Set(
    'card cards visiting business wedding marriage invitations invitation paper printing print stationery custom premium poster posters banner banners mug mugs sticker stickers notebook notebooks bag bags potli bridal envelope envelopes label labels box boxes photo album frame calendar gift gifts pen pens tshirt shirt t shirts book books copies copy shop menu menus brochure flyers flyer receipt pamphlet design logo digital acrylic vinyl standee flex delivery offset stamp stamps embroidery keychain magnet magnets bottle bottles कॉपी कार्ड शादी निमंत्रण पोस्टर बैनर प्रिंट स्टिकर पोटली बैग کاغذ کارڈ شادی دعوت پوسٹر بینر پرنٹ'.split(
        ' ',
    ),
);
export function demand(value) {
    if (typeof value !== 'string') return;
    const term = value.trim().toLowerCase().replace(/\s+/g, ' ');
    if (term && term.length <= 48 && term.split(' ').every((w) => words.has(w))) return term;
}
