// كل ماركات السيارات اللي تنباع أو تمشي في السعودية، وأشهر موديلاتها. «العربي/English»: الاثنين ينبحث فيهم.
// المصادر: سيارة (syarah.com/carsguide/car-types-saudi-arabia) ويلا موتور السعودية، ديسمبر 2026.
// ناقصة سيارة؟ المندوب يكتب اسمها بنفسه، فالقائمة تسهيل وما تمنع شي.
export type CarBrand = { name: string; en: string; models: string[] };

const b = (name: string, en: string, models: string): CarBrand => ({ name, en, models: models ? models.split("، ") : [] });

export const CAR_BRANDS: CarBrand[] = [
  b("تويوتا", "Toyota", "كامري/Camry، كورولا/Corolla، كورولا كروس/Corolla Cross، يارس/Yaris، لاندكروزر/Land Cruiser، شاص/Land Cruiser 70، برادو/Prado، هايلكس/Hilux، فورتشنر/Fortuner، راف فور/RAV4، هايلاندر/Highlander، انوفا/Innova، هايس/Hiace، رايز/Raize، أفالون/Avalon، كراون/Crown، سيكويا/Sequoia، تندرا/Tundra، جرانفيا/Granvia، كوستر/Coaster، فيلوز/Veloz، راش/Rush، إف جي/FJ Cruiser، سوبرا/Supra، أوريون/Aurion"),
  b("هيونداي", "Hyundai", "أكسنت/Accent، إلنترا/Elantra، سوناتا/Sonata، أزيرا/Azera، توسان/Tucson، سنتافي/Santa Fe، باليسيد/Palisade، كريتا/Creta، كونا/Kona، فينيو/Venue، ستاريا/Staria، ستارجيزر/Stargazer، i10، H1"),
  b("كيا", "Kia", "بيجاس/Pegas، ريو/Rio، سيراتو/Cerato، K3، K4، K5، K8، أوبتيما/Optima، كادينزا/Cadenza، سبورتاج/Sportage، سورنتو/Sorento، سيلتوس/Seltos، سونيت/Sonet، تيلورايد/Telluride، كرنفال/Carnival، كارنز/Carens، سول/Soul، ستينجر/Stinger، بيكانتو/Picanto، موهافي/Mohave، تاسمان/Tasman، EV6"),
  b("نيسان", "Nissan", "باترول/Patrol، باترول سفاري/Patrol Safari، صني/Sunny، ألتيما/Altima، ماكسيما/Maxima، سنترا/Sentra، إكس تريل/X-Trail، باثفايندر/Pathfinder، كيكس/Kicks، ماجنايت/Magnite، إكستيرا/Xterra، نافارا/Navara، ددسن/Datsun، أورفان/Urvan، مورانو/Murano، أرمادا/Armada"),
  b("فورد", "Ford", "توروس/Taurus، تيريتوري/Territory، إكسبلورر/Explorer، إكسبدشن/Expedition، إيدج/Edge، إيفرست/Everest، برونكو/Bronco، رينجر/Ranger، F-150، موستنج/Mustang، فيوجن/Fusion، كراون فيكتوريا/Crown Victoria، ترانزيت/Transit"),
  b("شفروليه", "Chevrolet", "تاهو/Tahoe، سوبربان/Suburban، ترافيرس/Traverse، بليزر/Blazer، كابتيفا/Captiva، جروف/Groove، ماليبو/Malibu، إمبالا/Impala، كابريس/Caprice، كروز/Cruze، أفيو/Aveo، سيلفرادو/Silverado، كمارو/Camaro، كورفيت/Corvette، تريل بليزر/Trailblazer"),
  b("جي إم سي", "GMC", "يوكن/Yukon، يوكن دينالي/Yukon Denali، سييرا/Sierra، أكاديا/Acadia، تيرين/Terrain، سفانا/Savana، هامر كهرباء/Hummer EV"),
  b("هوندا", "Honda", "أكورد/Accord، سيفيك/Civic، سيتي/City، CR-V، HR-V، ZR-V، بايلوت/Pilot، أوديسي/Odyssey"),
  b("لكزس", "Lexus", "ES، LS، IS، GS، LX، GX، RX، NX، UX، LM، TX، LBX"),
  b("مرسيدس", "Mercedes Benz", "A كلاس/A Class، C كلاس/C Class، E كلاس/E Class، S كلاس/S Class، G كلاس/G Class جي كلاس، CLA، CLS، GLA، GLB، GLC، GLE، GLS، مايباخ/Maybach، V كلاس/V Class، سبرنتر/Sprinter، EQS"),
  b("بي إم دبليو", "BMW", "الفئة الأولى/1 Series، الفئة الثانية/2 Series، الفئة الثالثة/3 Series، الفئة الرابعة/4 Series، الفئة الخامسة/5 Series، الفئة السابعة/7 Series، الفئة الثامنة/8 Series، X1، X2، X3، X4، X5، X6، X7، XM، iX، i4، i7"),
  b("شانجان", "Changan", "ألسفن/Alsvin، إيدو/Eado، يوني V/UNI-V، يوني K/UNI-K، يوني T/UNI-T، CS35، CS55، CS75، CS85، CS95، هنتر/Hunter"),
  b("إم جي", "MG", "MG3، MG5، MG6، MG7، GT، ZS، HS، RX5، RX8، RX9، ون/One، ويل/Whale، T60"),
  b("جيلي", "Geely", "إمجراند/Emgrand، كولراي/Coolray، ستاراي/Starray، مونجارو/Monjaro، توجيلا/Tugella، أوكافانجو/Okavango، بريفيس/Preface، بينراي/Binray، أزكارا/Azkarra، EX5"),
  b("شيري", "Chery", "أريزو 5/Arrizo 5، أريزو 6/Arrizo 6، أريزو 8/Arrizo 8، تيجو 2/Tiggo 2، تيجو 4/Tiggo 4، تيجو 7/Tiggo 7، تيجو 8/Tiggo 8، تيجو 9/Tiggo 9"),
  b("هافال", "Haval", "جوليان/Jolion، H2، H6، H9، دارجو/Dargo"),
  b("جريت وول", "Great Wall GWM", "بوير/Poer، وينجل/Wingle"),
  b("تانك", "Tank GWM", "تانك 300/Tank 300، تانك 500/Tank 500، تانك 700/Tank 700"),
  b("جيتور", "Jetour", "X50، X70، X90، داشينج/Dashing، T1، T2"),
  b("بي واي دي", "BYD", "أتو 3/Atto 3، سيل/Seal، هان/Han، تانج/Tang، سونج بلس/Song Plus، دولفين/Dolphin، شارك/Shark، تشين/Qin"),
  b("مازدا", "Mazda", "مازدا 2/Mazda 2، مازدا 3/Mazda 3، مازدا 6/Mazda 6، CX-3، CX-30، CX-5، CX-9، CX-60، CX-90، BT-50"),
  b("ميتسوبيشي", "Mitsubishi", "باجيرو/Pajero، مونتيرو سبورت/Montero Sport، أوتلاندر/Outlander، إكليبس كروس/Eclipse Cross، ASX، أتراج/Attrage، لانسر/Lancer، إكسباندر/Xpander، L200"),
  b("سوزوكي", "Suzuki", "سويفت/Swift، ديزاير/Dzire، سياز/Ciaz، بالينو/Baleno، جيمني/Jimny، فيتارا/Vitara، جراند فيتارا/Grand Vitara، فرونكس/Fronx، إرتيجا/Ertiga، XL7، سيليريو/Celerio، APV"),
  b("إيسوزو", "Isuzu", "ديماكس/D-Max، MU-X، دينا إيسوزو/NPR"),
  b("جيب", "Jeep", "رانجلر/Wrangler، جراند شيروكي/Grand Cherokee، شيروكي/Cherokee، كومباس/Compass، رينيجيد/Renegade، جلاديتور/Gladiator، جراند واجونير/Grand Wagoneer"),
  b("دودج", "Dodge", "تشارجر/Charger، تشالنجر/Challenger، دورانجو/Durango"),
  b("رام", "RAM", "رام 1500/RAM 1500، رام TRX/RAM TRX"),
  b("كرايسلر", "Chrysler", "300C، باسيفيكا/Pacifica"),
  b("كاديلاك", "Cadillac", "إسكاليد/Escalade، CT4، CT5، XT4، XT5، XT6، ليريك/Lyriq"),
  b("لينكولن", "Lincoln", "نافيجيتور/Navigator، أفياتور/Aviator، نوتيلوس/Nautilus، كورسير/Corsair، كونتيننتال/Continental"),
  b("إنفينيتي", "Infiniti", "Q50، Q60، Q70، QX50، QX55، QX60، QX80"),
  b("جينيسيس", "Genesis", "G70، G80، G90، GV60، GV70، GV80"),
  b("لاند روفر", "Land Rover Range Rover", "رنج روفر/Range Rover، رنج سبورت/Range Rover Sport، فيلار/Velar، إيفوك/Evoque، ديفندر/Defender، ديسكفري/Discovery"),
  b("بورشه", "Porsche", "كايين/Cayenne، ماكان/Macan، باناميرا/Panamera، بورشه 911/Porsche 911، تايكان/Taycan، بوكستر/Boxster، كايمن/Cayman"),
  b("أودي", "Audi", "A3، A4، A5، A6، A7، A8، Q2، Q3، Q5، Q7، Q8، إي ترون/e-tron"),
  b("فولكس فاجن", "Volkswagen VW", "تيجوان/Tiguan، تيرامونت/Teramont، طوارق/Touareg، تي روك/T-Roc، جولف/Golf، جيتا/Jetta، باسات/Passat، أماروك/Amarok، كادي/Caddy"),
  b("رينو", "Renault", "داستر/Duster، كوليوس/Koleos، سيمبول/Symbol، ميجان/Megane، تاليانت/Taliant، دوكر/Dokker، تاليسمان/Talisman"),
  b("بيجو", "Peugeot", "بيجو 208/Peugeot 208، بيجو 301/Peugeot 301، بيجو 2008/Peugeot 2008، بيجو 3008/Peugeot 3008، بيجو 408/Peugeot 408، بيجو 5008/Peugeot 5008، بيجو 508/Peugeot 508، لاندتريك/Landtrek، بارتنر/Partner"),
  b("ستروين", "Citroen", "C3، C4، C5، بيرلينجو/Berlingo"),
  b("جاك", "JAC", "J7، JS3، JS4، JS6، JS8، T6، T8، T9"),
  b("جي إيه سي", "GAC", "إمباو/Empow، إمكو/Emkoo، إمزوم/Emzoom، GA4، GA6، GA8، GS3، GS4، GS5، GS8، GN6، M8"),
  b("إكسيد", "Exeed", "LX، TXL، VX، RX"),
  b("أومودا", "Omoda", "أومودا C5/Omoda C5، أومودا C7/Omoda C7"),
  b("جايكو", "Jaecoo", "J7، J8"),
  b("هونشي", "Hongqi", "H5، H7، H9، HS3، HS5، HS7، E-HS9"),
  b("بايك", "BAIC", "BJ30، BJ40، BJ60، BJ80، X3، X7، X55"),
  b("بستون", "Bestune", "T33، T55، T77، T90، T99، B70"),
  b("دونج فينج", "Dongfeng", "شاين/Shine، AX7، ماج/Mage، ريتش 6/Rich 6"),
  b("فورثينج", "Forthing", "T5، يورت/Yacht، فرايداي/Friday"),
  b("ساوايست", "Soueast", "S06، S07، S09، DX5"),
  b("كايي", "Kaiyi", "E5، X3، X7"),
  b("ديبال", "Deepal", "S05، S07، L07، G318"),
  b("أفاتار", "Avatr", "أفاتار 11/Avatr 11، أفاتار 12/Avatr 12"),
  b("روكس", "ROX", "روكس 01/ROX 01"),
  b("لي أوتو", "Li Auto", "L6، L7، L8، L9"),
  b("دينزا", "Denza", "D9، B5، B8، Z9"),
  b("زيكر", "Zeekr", "زيكر 001/Zeekr 001، زيكر 7X/Zeekr 7X، زيكر 009/Zeekr 009، زيكر X/Zeekr X"),
  b("إكس بينج", "Xpeng", "G6، G9، P7"),
  b("نيو", "NIO", "ES6، ES8، ET5، ET7"),
  b("لينك آند كو", "Lynk & Co", "لينك 01/Lynk 01، لينك 03/Lynk 03، لينك 05/Lynk 05، لينك 09/Lynk 09"),
  b("آي كار", "iCAR iCaur", "آي كار 03/iCAR 03، V23"),
  b("ماكسوس", "Maxus", "D60، D90، G10، G50، T60، T90، ديليفر/Deliver"),
  b("فوتون", "Foton", "تونلاند/Tunland، فيو/View، أومارك/Aumark"),
  b("جي إم سي (JMC)", "JMC", "فيجوس/Vigus، كاري/Carrying"),
  b("زد إكس أوتو", "ZX Auto ZNA", "جراند تايجر/Grand Tiger، تيرالورد/Terralord"),
  b("ليفان", "Lifan Livan", "X3، X6، X60"),
  b("فاو", "FAW", ""),
  b("تسلا", "Tesla", "موديل 3/Model 3، موديل Y/Model Y، موديل S/Model S، موديل X/Model X، سايبرتراك/Cybertruck"),
  b("لوسيد", "Lucid", "إير/Air، جرافيتي/Gravity"),
  b("بولستار", "Polestar", "بولستار 2/Polestar 2، بولستار 3/Polestar 3، بولستار 4/Polestar 4"),
  b("فولفو", "Volvo", "S60، S90، XC40، XC60، XC90، EX30"),
  b("سوبارو", "Subaru", "فورستر/Forester، أوتباك/Outback، إمبريزا/Impreza، XV، WRX"),
  b("ميني", "MINI", "ميني كوبر/Mini Cooper، كانتري مان/Countryman"),
  b("سمارت", "Smart", "سمارت 1/Smart 1، سمارت 3/Smart 3، سمارت فورتو/Smart Fortwo"),
  b("سكودا", "Skoda", "أوكتافيا/Octavia، سوبيرب/Superb، كودياك/Kodiaq، كاروك/Karoq، كوشاك/Kushaq"),
  b("جاغوار", "Jaguar", "XE، XF، XJ، F-Pace، E-Pace"),
  b("ألفا روميو", "Alfa Romeo", "جوليا/Giulia، ستيلفيو/Stelvio، تونالي/Tonale"),
  b("فيات", "Fiat", "فيات 500/Fiat 500، فيورينو/Fiorino، دوبلو/Doblo"),
  b("مازيراتي", "Maserati", "جيبلي/Ghibli، ليفانتي/Levante، كواتروبورتيه/Quattroporte، جريكالي/Grecale"),
  b("بنتلي", "Bentley", "بنتايجا/Bentayga، كونتيننتال GT/Continental GT، فلاينج سبير/Flying Spur"),
  b("رولز رويس", "Rolls Royce", "كولينان/Cullinan، جوست/Ghost، فانتوم/Phantom، سبكتر/Spectre"),
  b("لامبورغيني", "Lamborghini", "أوروس/Urus، هوراكان/Huracan، أفينتادور/Aventador"),
  b("فيراري", "Ferrari", "بوروسانجوي/Purosangue، روما/Roma، F8"),
  b("أستون مارتن", "Aston Martin", "DBX، فانتاج/Vantage، DB12"),
  b("ماكلارين", "McLaren", ""),
  b("لوتس", "Lotus", "إيليتر/Eletre، إميرا/Emira"),
  b("هامر", "Hummer", "H2، H3"),
  b("كي جي إم سانج يونج", "KGM SsangYong", "تيفولي/Tivoli، كوراندو/Korando، ريكستون/Rexton، موسو/Musso، توريس/Torres"),
  b("دايهاتسو", "Daihatsu", "تيريوس/Terios، سيريون/Sirion، جران ماكس/Gran Max"),
  b("دايو", "Daewoo", ""),
  b("لادا", "Lada", "نيفا/Niva، جرانتا/Granta"),
  b("إينيوس", "Ineos", "جرينادير/Grenadier"),
  b("هينو", "Hino", ""),
  b("إيفيكو", "Iveco", "ديلي/Daily"),
  b("غيرها", "Other", "دباب/Motorcycle Bike، باص/Bus، دينا/Truck، تاكسي/Taxi"),
];

/** أول ما تفتح القائمة وقبل ما يكون للجهاز سيارات سابقة */
export const POPULAR_CARS = ["كامري", "أكسنت", "هايلكس", "إلنترا", "تاهو", "يوكن", "باترول", "كورولا", "سوناتا", "لاندكروزر", "توروس", "يارس"];

/** نفس الكلمة بأي كتابة: همزات، تاء مربوطة، مسافات، أرقام عربية، وحروف كبيرة */
export const carKey = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f\u064b-\u0655\u0640]/g, "")
  .replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace(/[^a-z0-9\u0621-\u064a]/g, "");

export type CarOption = { name: string; label: string; brand: string; key: string[] };

/** الاسم اللي ينحفظ مع الطلب: «كامري» تكفي لحالها، و«CS75» أو «موديل 3» لازم معها الماركة */
const saved = (brand: string, model: string) => (!/[\u0621-\u064a]{3}/.test(model) || /^(الفئة|موديل) |كلاس$/.test(model) ? `${brand} ${model}` : model);

export const modelsOf = (brand: CarBrand): CarOption[] => brand.models.map((m) => {
  const [ar, en = ""] = m.split("/");
  return { name: saved(brand.name, ar), label: ar, brand: brand.name, key: [ar, en, brand.name + ar, `${brand.en}${en || ar}`].map(carKey).filter(Boolean) };
});
const ALL: CarOption[] = CAR_BRANDS.flatMap((x) => [...(x.name === "غيرها" ? [] : [{ name: x.name, label: x.name, brand: "", key: [x.name, x.en, ...x.en.split(" ")].map(carKey) }]), ...modelsOf(x)]);

/** بحث بالعربي أو الإنجليزي. اللي يبدأ بالكلمة أول، وبعده اللي فيه الكلمة */
export function searchCars(q: string, max = 24): CarOption[] {
  const k = carKey(q);
  if (!k) return [];
  const rank = (c: CarOption) => (c.key.some((x) => x === k) ? 0 : c.key.some((x) => x.startsWith(k)) ? 1 : c.key.some((x) => x.includes(k)) ? 2 : 3);
  return ALL.map((c) => ({ c, r: rank(c) })).filter((x) => x.r < 3).sort((a, z) => a.r - z.r).slice(0, max).map((x) => x.c);
}
