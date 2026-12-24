/**
 * Mock content for the PAPYRUS frontend prototype.
 * Every price, product and order here is demo data; the Figma/Blade port reads
 * the same shapes from the Laravel backend later.
 */

export const money = (value) => new Intl.NumberFormat('fa-IR').format(Math.round(value));
export const faNum = (value) => new Intl.NumberFormat('fa-IR').format(value);

export const site = {
  name: 'پاپیروس',
  latin: 'PAPYRUS',
  tagline: 'چاپ و بسته‌بندی اختصاصی',
  descriptor: 'چاپ و بسته‌بندی',
  phone: '۰۲۱ ۹۱۰۰ ۲۲۳۳',
  phoneHref: 'tel:+982191002233',
  mobile: '۰۹۱۲ ۳۴۵ ۶۷۸۹',
  email: 'hello@papyrus.ir',
  emailHref: 'mailto:hello@papyrus.ir',
  address: 'تهران، خیابان ولیعصر، بالاتر از پارک ساعی، پلاک ۱۲۴، طبقه سوم',
  workshop: 'کارگاه: تهران، بزرگراه فتح، شهرک صنعتی چهاردانگه، خیابان ۱۲، پلاک ۸',
  hours: 'شنبه تا چهارشنبه ۹ تا ۱۸ | پنجشنبه ۹ تا ۱۳',
  instagram: 'https://instagram.com/papyrus',
  telegram: 'https://t.me/papyrus',
  whatsapp: 'https://wa.me/989123456789',
  linkedin: 'https://linkedin.com',
  established: '۱۳۹۲',
  shippingThreshold: 5000000,
  shippingLabel: 'ارسال رایگان سفارش‌های بالای ۵ میلیون تومان',
  announcement: 'سفارش‌های ثبت‌شده تا ساعت ۱۴، همان روز وارد صف تولید می‌شوند.',
};

export const categories = [
  {
    slug: 'bags',
    name: 'ساک دستی و بگ کاغذی',
    shortName: 'ساک دستی',
    description: 'ساک دستی کرافت، گلاسه و لوکس با دسته کاغذی، طنابی و پارچه‌ای؛ آماده یا با چاپ اختصاصی برند شما.',
    image: 'images/cat-bags.jpg',
    imageAlt: 'ساک دستی کاغذی کرافت پاپیروس',
    icon: 'bag',
    from: 18500,
  },
  {
    slug: 'boxes',
    name: 'جعبه و بسته‌بندی رستورانی',
    shortName: 'جعبه و بسته‌بندی',
    description: 'جعبه‌های حمل غذا، جعبه شیرینی با پنجره و جعبه‌های ریگید لوکس برای هدیه و بسته‌بندی برند.',
    image: 'images/cat-boxes.jpg',
    imageAlt: 'جعبه‌های بسته‌بندی رستورانی کرافت',
    icon: 'box',
    from: 14200,
  },
  {
    slug: 'cups',
    name: 'لیوان کاغذی',
    shortName: 'لیوان کاغذی',
    description: 'لیوان کاغذی تک‌جداره و دوجداره در حجم‌های مختلف، همراه با جلد و درب؛ مناسب کافه و رستوران.',
    image: 'images/cat-cups.jpg',
    imageAlt: 'لیوان کاغذی با جلد کرافت',
    icon: 'cup',
    from: 3200,
  },
  {
    slug: 'print',
    name: 'محصولات چاپی و تبلیغاتی',
    shortName: 'محصولات چاپی',
    description: 'کارت ویزیت، ست اداری، برچسب و استیکر و اقلام تبلیغاتی با چاپ افست و دیجیتال.',
    image: 'images/cat-print.jpg',
    imageAlt: 'ست چاپی شامل کارت ویزیت و بروشور',
    icon: 'print',
    from: 2400,
  },
];

const optionGroup = (key, label, choices, note = '') => ({ key, label, choices, note });

export const products = [
  {
    slug: 'sak-dasti-kraft',
    name: 'ساک دستی کرافت',
    category: 'bags',
    type: 'ready',
    price: 18500,
    unit: 'عدد',
    minQty: 50,
    step: 50,
    image: 'images/cat-bags.jpg',
    imageAlt: 'ساک دستی کرافت با دسته کاغذی',
    gallery: ['images/cat-bags.jpg', 'images/product-white-bag.jpg', 'images/atelier.jpg'],
    short: 'ساک دستی کرافت ۱۲۰ گرمی با دسته کاغذی پیچیده؛ انتخاب همیشگی بوتیک‌ها و فروشگاه‌های هدیه.',
    body: [
      'ساک دستی کرافت پاپیروس از کاغذ کرافت ۱۲۰ گرمی تولید می‌شود؛ مقاوم در برابر پارگی و مناسب وزن‌های متوسط تا ۵ کیلوگرم.',
      'دسته کاغذی پیچیده با چسب مخصوص، تحمل بار بالا و ظاهری یکدست ایجاد می‌کند. این ساک در رنگ طبیعی کرافت و در صورت سفارش، با چاپ اختصاصی برند ارائه می‌شود.',
      'برای سفارش‌های بالای ۵۰۰ عدد، امکان تولید در ابعاد سفارشی نیز وجود دارد.',
    ],
    specs: [
      { k: 'جنس', v: 'کرافت ۱۲۰ گرمی' },
      { k: 'ابعاد', v: '۲۵ × ۳۵ × ۱۰ سانتی‌متر' },
      { k: 'دسته', v: 'کاغذی پیچیده' },
      { k: 'حداقل سفارش', v: '۵۰ عدد' },
      { k: 'زمان تولید', v: '۳ تا ۵ روز کاری' },
    ],
    options: [
      optionGroup('size', 'ابعاد', [
        { label: 'کوچک ۲۰×۲۵', delta: 0 },
        { label: 'متوسط ۲۵×۳۵', delta: 1800 },
        { label: 'بزرگ ۳۵×۴۵', delta: 4200 },
      ]),
    ],
    badge: 'پرفروش',
    featured: true,
    bestseller: true,
    stock: true,
    rating: 4.8,
    reviews: 46,
  },
  {
    slug: 'sak-dasti-lux',
    name: 'ساک دستی لوکس سفید',
    category: 'bags',
    type: 'ready',
    price: 34000,
    unit: 'عدد',
    minQty: 25,
    step: 25,
    image: 'images/product-white-bag.jpg',
    imageAlt: 'ساک دستی لوکس سفید با دسته طنابی',
    gallery: ['images/product-white-bag.jpg', 'images/cat-bags.jpg', 'images/product-rigid-box.jpg'],
    short: 'ساک سفید مات با دسته طنابی و برچسب برنزی؛ بسته‌بندی مناسب بوتیک، جواهر و هدیه.',
    body: [
      'ساک دستی لوکس پاپیروس روی مقوای ۲۵۰ گرمی سفید مات تولید می‌شود و در برابر آب و اثر انگشت مقاوم است.',
      'دسته طنابی سفید با بست فلزی، ظاهری مینیمال و مقاوم ایجاد می‌کند. برچسب برنزی روی ساک، بدون نیاز به چاپ اضافه، هویت برند را منتقل می‌کند.',
    ],
    specs: [
      { k: 'جنس', v: 'مقوای ۲۵۰ گرمی سفید مات' },
      { k: 'ابعاد', v: '۲۲ × ۳۰ × ۹ سانتی‌متر' },
      { k: 'دسته', v: 'طنابی سفید' },
      { k: 'حداقل سفارش', v: '۲۵ عدد' },
      { k: 'زمان تولید', v: '۳ روز کاری' },
    ],
    options: [],
    badge: 'ویژه',
    featured: true,
    bestseller: false,
    stock: true,
    rating: 4.9,
    reviews: 18,
  },
  {
    slug: 'jabe-rigid-lux',
    name: 'جعبه ریگید لوکس',
    category: 'boxes',
    type: 'ready',
    price: 98000,
    unit: 'عدد',
    minQty: 10,
    step: 10,
    image: 'images/product-rigid-box.jpg',
    imageAlt: 'جعبه ریگید لوکس با لبه برنزی',
    gallery: ['images/product-rigid-box.jpg', 'images/product-white-bag.jpg', 'images/atelier.jpg'],
    short: 'جعبه ریگید با درب مغناطیسی، روکش مات و لبه فویل برنزی؛ برای هدیه و محصولات پرمیوم.',
    body: [
      'جعبه ریگید پاپیروس از مقوای ۲ میلی‌متری ساخته می‌شود و ساختاری کاملاً محکم دارد؛ مناسب بسته‌بندی هدیه، عطر، جواهر و محصولات پرمیوم.',
      'روکش مات ضدلک، درب مغناطیسی و کاغذ کاهی داخلی، تجربه باز کردن جعبه را به بخشی از تجربه برند تبدیل می‌کند.',
    ],
    specs: [
      { k: 'جنس', v: 'مقوای ریگید ۲ میلی‌متری' },
      { k: 'ابعاد', v: '۲۰ × ۲۰ × ۸ سانتی‌متر' },
      { k: 'درب', v: 'مغناطیسی' },
      { k: 'حداقل سفارش', v: '۱۰ عدد' },
      { k: 'زمان تولید', v: '۵ روز کاری' },
    ],
    options: [],
    badge: 'لوکس',
    featured: true,
    bestseller: false,
    stock: true,
    rating: 5,
    reviews: 9,
  },
  {
    slug: 'jabe-restaurant',
    name: 'جعبه رستورانی کرافت',
    category: 'boxes',
    type: 'ready',
    price: 14200,
    unit: 'عدد',
    minQty: 50,
    step: 50,
    image: 'images/cat-boxes.jpg',
    imageAlt: 'جعبه رستورانی کرافت برای حمل غذا',
    gallery: ['images/cat-boxes.jpg', 'images/product-bakery-box.jpg', 'images/atelier.jpg'],
    short: 'جعبه حمل غذای کرافت با پوشش داخلی مقاوم به روغن؛ مناسب بیرون‌بر و کترینگ.',
    body: [
      'جعبه رستورانی پاپیروس از مقوای کرافت ۳۰۰ گرمی با پوشش داخلی مقاوم به روغن و رطوبت تولید می‌شود.',
      'طراحی یک‌تکه با قفل‌های تاشو، مونتاژ سریع را برای تیم آشپزخانه ممکن می‌کند و از نشت غذا جلوگیری می‌کند.',
    ],
    specs: [
      { k: 'جنس', v: 'کرافت ۳۰۰ گرمی با پوشش PE' },
      { k: 'ابعاد', v: '۲۲ × ۱۵ × ۷ سانتی‌متر' },
      { k: 'مقاومت', v: 'روغن و رطوبت' },
      { k: 'حداقل سفارش', v: '۵۰ عدد' },
      { k: 'زمان تولید', v: '۲ تا ۴ روز کاری' },
    ],
    options: [],
    badge: 'پرفروش',
    featured: false,
    bestseller: true,
    stock: true,
    rating: 4.7,
    reviews: 63,
  },
  {
    slug: 'jabe-shirini',
    name: 'جعبه شیرینی با پنجره',
    category: 'boxes',
    type: 'ready',
    price: 22500,
    unit: 'عدد',
    minQty: 25,
    step: 25,
    image: 'images/product-bakery-box.jpg',
    imageAlt: 'جعبه شیرینی با پنجره شفاف و دسته کاغذی',
    gallery: ['images/product-bakery-box.jpg', 'images/cat-boxes.jpg', 'images/product-labels.jpg'],
    short: 'جعبه قنادی با پنجره شفاف و دسته کاغذی؛ نمایش شیرینی بدون باز کردن جعبه.',
    body: [
      'جعبه شیرینی پاپیروس با پنجره PET شفاف و مقوای کرافت ۳۰۰ گرمی تولید می‌شود؛ ترکیبی از نمایش بهتر محصول و مقاومت مناسب حمل.',
      'دسته کاغذی تاشو حمل آسان‌تر را ممکن می‌کند و پنجره شفاف، بدون نیاز به چاپ اضافه، محصول را به مشتری نشان می‌دهد.',
    ],
    specs: [
      { k: 'جنس', v: 'کرافت ۳۰۰ گرمی + پنجره PET' },
      { k: 'ابعاد', v: '۲۰ × ۲۰ × ۱۰ سانتی‌متر' },
      { k: 'دسته', v: 'کاغذی تاشو' },
      { k: 'حداقل سفارش', v: '۲۵ عدد' },
      { k: 'زمان تولید', v: '۳ روز کاری' },
    ],
    options: [],
    badge: '',
    featured: false,
    bestseller: true,
    stock: true,
    rating: 4.6,
    reviews: 34,
  },
  {
    slug: 'livan-dojodare',
    name: 'لیوان کاغذی دوجداره',
    category: 'cups',
    type: 'ready',
    price: 4800,
    unit: 'عدد',
    minQty: 100,
    step: 100,
    image: 'images/product-charcoal-cup.jpg',
    imageAlt: 'لیوان کاغذی دوجداره ذغالی با جلد کرافت',
    gallery: ['images/product-charcoal-cup.jpg', 'images/cat-cups.jpg', 'images/atelier.jpg'],
    short: 'لیوان دوجداره ۱۲ اونس با عایق حرارتی و جلد کرافت؛ مناسب نوشیدنی گرم.',
    body: [
      'لیوان دوجداره پاپیروس با دو لایه کاغذ فودگرید و لایه هوای میانی، دمای نوشیدنی گرم را تا ۴۰ دقیقه حفظ می‌کند.',
      'سطح خارجی مات و ضدتعریق است و جلد کرافت، چاپ برند را بدون آسیب به بدنه لیوان ممکن می‌کند.',
    ],
    specs: [
      { k: 'حجم', v: '۱۲ اونس (۳۵۰ میلی‌لیتر)' },
      { k: 'جنس', v: 'کاغذ فودگرید دوجداره' },
      { k: 'جلد', v: 'کرافت ۲۸۰ گرمی' },
      { k: 'حداقل سفارش', v: '۱۰۰ عدد' },
      { k: 'زمان تولید', v: '۲ روز کاری' },
    ],
    options: [
      optionGroup('pack', 'بسته‌بندی', [
        { label: 'بسته ۵۰ عددی', delta: 0 },
        { label: 'کارتن ۱۰۰۰ عددی', delta: -300 },
      ]),
    ],
    badge: 'پرفروش',
    featured: true,
    bestseller: true,
    stock: true,
    rating: 4.8,
    reviews: 88,
  },
  {
    slug: 'livan-kraft',
    name: 'لیوان کاغذی کرافت',
    category: 'cups',
    type: 'ready',
    price: 3200,
    unit: 'عدد',
    minQty: 100,
    step: 100,
    image: 'images/cat-cups.jpg',
    imageAlt: 'لیوان کاغذی کرافت با جلد',
    gallery: ['images/cat-cups.jpg', 'images/product-charcoal-cup.jpg', 'images/product-labels.jpg'],
    short: 'لیوان تک‌جداره کرافت ۸ اونس با جلد هم‌رنگ؛ اقتصادی و مناسب سرو روزانه.',
    body: [
      'لیوان کرافت تک‌جداره با پوشش داخلی فودگرید، گزینه اقتصادی کافه‌ها برای سرو روزانه است.',
      'جلد کرافت هم‌رنگ، هم عایق حرارت است و هم امکان چاپ اختصاصی روی سطح کوچک‌تر را فراهم می‌کند.',
    ],
    specs: [
      { k: 'حجم', v: '۸ اونس (۲۴۰ میلی‌لیتر)' },
      { k: 'جنس', v: 'کرافت فودگرید' },
      { k: 'جلد', v: 'کرافت' },
      { k: 'حداقل سفارش', v: '۱۰۰ عدد' },
      { k: 'زمان تولید', v: '۲ روز کاری' },
    ],
    options: [],
    badge: '',
    featured: false,
    bestseller: false,
    stock: true,
    rating: 4.5,
    reviews: 41,
  },
  {
    slug: 'set-neveshtafzar',
    name: 'ست نوشت‌افزار اداری',
    category: 'print',
    type: 'ready',
    price: 285000,
    unit: 'ست',
    minQty: 1,
    step: 1,
    image: 'images/product-stationery.jpg',
    imageAlt: 'ست نوشت‌افزار شامل دفتر و کارت',
    gallery: ['images/product-stationery.jpg', 'images/cat-print.jpg', 'images/product-labels.jpg'],
    short: 'دفتر یادداشت با جلد کتان، کارت ویزیت و مداد؛ بسته‌بندی هدیه سازمانی.',
    body: [
      'ست نوشت‌افزار پاپیروس شامل دفتر یادداشت ۱۴۴ صفحه‌ای با جلد کتان، ۵۰ عدد کارت ویزیت و مداد کاغذی است.',
      'این ست در جعبه ریگید با کاغذ کاهی ارائه می‌شود و برای هدیه سازمانی و رویدادها مناسب است.',
    ],
    specs: [
      { k: 'محتویات', v: 'دفتر، کارت ویزیت، مداد' },
      { k: 'جلد', v: 'کتان با برچسب برنزی' },
      { k: 'تعداد صفحه', v: '۱۴۴ صفحه' },
      { k: 'حداقل سفارش', v: '۱ ست' },
      { k: 'زمان تولید', v: '۱ روز کاری' },
    ],
    options: [],
    badge: 'جدید',
    featured: true,
    bestseller: false,
    stock: true,
    rating: 4.7,
    reviews: 12,
  },
  {
    slug: 'cart-visit',
    name: 'کارت ویزیت مات',
    category: 'print',
    type: 'ready',
    price: 480000,
    unit: 'بسته ۱۰۰۰ عددی',
    minQty: 1,
    step: 1,
    image: 'images/cat-print.jpg',
    imageAlt: 'کارت ویزیت و ست چاپی',
    gallery: ['images/cat-print.jpg', 'images/product-labels.jpg', 'images/product-stationery.jpg'],
    short: 'کارت ویزیت ۳۵۰ گرمی با روکش مات و چاپ افست چهاررنگ؛ بسته ۱۰۰۰ عددی.',
    body: [
      'کارت ویزیت پاپیروس روی مقوای ۳۵۰ گرمی با روکش مات تولید می‌شود؛ سطحی دلپذیر برای لمس و مقاوم در برابر خط‌خوردگی.',
      'چاپ افست چهاررنگ، رنگ‌های یکدست در تمام تیراژ ارائه می‌دهد. امکان افزودن روکش برنزی موضعی در سفارش اختصاصی وجود دارد.',
    ],
    specs: [
      { k: 'جنس', v: 'مقوای ۳۵۰ گرمی' },
      { k: 'ابعاد', v: '۸.۵ × ۵ سانتی‌متر' },
      { k: 'روکش', v: 'مات' },
      { k: 'تعداد', v: '۱۰۰۰ عدد' },
      { k: 'زمان تولید', v: '۴ روز کاری' },
    ],
    options: [],
    badge: '',
    featured: false,
    bestseller: false,
    stock: true,
    rating: 4.6,
    reviews: 27,
  },
  {
    slug: 'barchasb',
    name: 'برچسب و استیکر',
    category: 'print',
    type: 'ready',
    price: 2400,
    unit: 'عدد',
    minQty: 100,
    step: 100,
    image: 'images/product-labels.jpg',
    imageAlt: 'برچسب و استیکر سفید و کرافت',
    gallery: ['images/product-labels.jpg', 'images/cat-print.jpg', 'images/product-bakery-box.jpg'],
    short: 'برچسب مات و کرافت در قالب‌های گرد، بیضی و مستطیل؛ مناسب بسته‌بندی محصول.',
    body: [
      'برچسب و استیکر پاپیروس روی کاغذ کرافت یا سفید مات با چسب دائمی تولید می‌شود.',
      'قالب‌های استاندارد گرد، بیضی و مستطیل موجود است و قالب اختصاصی با برش لیزری قابل سفارش است.',
    ],
    specs: [
      { k: 'جنس', v: 'کرافت / سفید مات' },
      { k: 'چسب', v: 'دائمی' },
      { k: 'قالب', v: 'گرد، بیضی، مستطیل' },
      { k: 'حداقل سفارش', v: '۱۰۰ عدد' },
      { k: 'زمان تولید', v: '۳ روز کاری' },
    ],
    options: [],
    badge: '',
    featured: false,
    bestseller: false,
    stock: false,
    rating: 4.4,
    reviews: 15,
  },
  {
    slug: 'sak-dasti-custom',
    name: 'ساک دستی چاپ اختصاصی',
    category: 'bags',
    type: 'custom',
    price: 21000,
    unit: 'عدد',
    minQty: 100,
    step: 100,
    image: 'images/product-white-bag.jpg',
    imageAlt: 'ساک دستی با چاپ اختصاصی',
    gallery: ['images/product-white-bag.jpg', 'images/cat-bags.jpg', 'images/atelier.jpg'],
    short: 'جنس، ابعاد، دسته و نوع چاپ را انتخاب کنید؛ قیمت هر عدد به‌صورت زنده محاسبه می‌شود.',
    body: [
      'ساک دستی اختصاصی پاپیروس از انتخاب جنس تا نوع چاپ، مطابق هویت برند شما ساخته می‌شود.',
      'پس از تأیید سفارش، فایل طراحی شما توسط تیم فنی بررسی می‌شود و در صورت نیاز، نمونه چاپی پیش از تولید انبوه ارسال می‌گردد.',
      'قیمت نمایش‌داده‌شده برآورد اولیه است؛ قیمت نهایی پس از بررسی فایل و تأیید پیش‌فاکتور در پنل مدیریت ثبت می‌شود.',
    ],
    specs: [
      { k: 'حداقل سفارش', v: '۱۰۰ عدد' },
      { k: 'روش چاپ', v: 'افست، دیجیتال، فلکسو' },
      { k: 'زمان تولید', v: '۵ تا ۷ روز کاری' },
      { k: 'نمونه', v: 'امکان نمونه قبل از تولید' },
      { k: 'فایل مورد نیاز', v: 'AI / PDF / CMYK' },
    ],
    options: [
      optionGroup('material', 'جنس', [
        { label: 'کرافت ۱۲۰ گرمی', delta: 0 },
        { label: 'کرافت ۱۵۰ گرمی', delta: 2500 },
        { label: 'گلاسه مات ۲۵۰ گرمی', delta: 4200 },
      ]),
      optionGroup('size', 'ابعاد', [
        { label: 'کوچک ۲۰×۲۵', delta: 0 },
        { label: 'متوسط ۲۵×۳۵', delta: 3000 },
        { label: 'بزرگ ۳۵×۴۵', delta: 6500 },
      ]),
      optionGroup('handle', 'دسته', [
        { label: 'کاغذی پیچیده', delta: 0 },
        { label: 'طنابی', delta: 2000 },
        { label: 'بدون دسته', delta: -800 },
      ]),
      optionGroup('print', 'نوع چاپ', [
        { label: 'یک‌رو تکرنگ', delta: 0 },
        { label: 'دورو تکرنگ', delta: 1500 },
        { label: 'چهاررنگ', delta: 3200 },
      ]),
    ],
    tiers: [
      { min: 500, discount: 0.06 },
      { min: 1000, discount: 0.12 },
      { min: 5000, discount: 0.18 },
    ],
    filesRequired: true,
    badge: 'سفارشی',
    featured: true,
    bestseller: false,
    stock: true,
    rating: 4.9,
    reviews: 21,
  },
  {
    slug: 'jabe-custom',
    name: 'جعبه بسته‌بندی اختصاصی',
    category: 'boxes',
    type: 'custom',
    price: 19500,
    unit: 'عدد',
    minQty: 100,
    step: 100,
    image: 'images/product-rigid-box.jpg',
    imageAlt: 'جعبه بسته‌بندی با چاپ اختصاصی',
    gallery: ['images/product-rigid-box.jpg', 'images/cat-boxes.jpg', 'images/product-bakery-box.jpg'],
    short: 'قالب، جنس، روکش و چاپ جعبه را انتخاب کنید؛ مناسب برندهایی با بسته‌بندی اختصاصی.',
    body: [
      'جعبه اختصاصی پاپیروس بر اساس کاربرد شما (حمل غذا، شیرینی، هدیه یا خرده‌فروشی) قالب‌سازی و تولید می‌شود.',
      'امکان انتخاب مقوا، روکش سلفون یا یووی موضعی و روش چاپ وجود دارد. برای قالب‌های اختصاصی، هزینه دایکات یک‌بار محاسبه می‌شود.',
      'قیمت نهایی پس از بررسی فایل و تأیید پیش‌فاکتور اعلام می‌شود.',
    ],
    specs: [
      { k: 'حداقل سفارش', v: '۱۰۰ عدد' },
      { k: 'قالب', v: 'استاندارد یا اختصاصی' },
      { k: 'زمان تولید', v: '۷ تا ۱۰ روز کاری' },
      { k: 'روکش', v: 'سلفون، یووی، بدون روکش' },
      { k: 'فایل مورد نیاز', v: 'AI / PDF / Dieline' },
    ],
    options: [
      optionGroup('material', 'جنس مقوا', [
        { label: 'پشت‌طوسی ۳۰۰ گرمی', delta: 0 },
        { label: 'ایندربرد ۳۵۰ گرمی', delta: 3500 },
        { label: 'کرافت ۳۰۰ گرمی', delta: 1200 },
      ]),
      optionGroup('size', 'ابعاد', [
        { label: 'کوچک ۱۵×۱۵', delta: 0 },
        { label: 'متوسط ۲۲×۲۲', delta: 2800 },
        { label: 'بزرگ ۳۰×۳۰', delta: 5200 },
      ]),
      optionGroup('coating', 'روکش', [
        { label: 'بدون روکش', delta: 0 },
        { label: 'سلفون مات', delta: 1800 },
        { label: 'یووی موضعی', delta: 2600 },
      ]),
      optionGroup('print', 'روش چاپ', [
        { label: 'افست', delta: 0 },
        { label: 'دیجیتال', delta: 2000 },
        { label: 'فلکسو', delta: 1000 },
      ]),
    ],
    tiers: [
      { min: 500, discount: 0.05 },
      { min: 1000, discount: 0.1 },
    ],
    filesRequired: true,
    badge: 'سفارشی',
    featured: true,
    bestseller: false,
    stock: true,
    rating: 4.8,
    reviews: 17,
  },
  {
    slug: 'livan-custom',
    name: 'لیوان کاغذی چاپ اختصاصی',
    category: 'cups',
    type: 'custom',
    price: 3900,
    unit: 'عدد',
    minQty: 500,
    step: 500,
    image: 'images/product-charcoal-cup.jpg',
    imageAlt: 'لیوان کاغذی با چاپ اختصاصی',
    gallery: ['images/product-charcoal-cup.jpg', 'images/cat-cups.jpg', 'images/product-labels.jpg'],
    short: 'حجم، جداره، جنس و چاپ لیوان را انتخاب کنید؛ مناسب کافه‌ها و برندهای نوشیدنی.',
    body: [
      'لیوان اختصاصی پاپیروس با چاپ روی جلد یا بدنه تولید می‌شود؛ ترکیب حجم و جداره، عایق حرارتی مورد نیاز شما را تعیین می‌کند.',
      'چاپ فودگرید با جوهر مخصوص مواد غذایی انجام می‌شود و نمونه رنگی پیش از تولید تأیید می‌گردد.',
      'قیمت نهایی پس از بررسی فایل و تأیید پیش‌فاکتور اعلام می‌شود.',
    ],
    specs: [
      { k: 'حداقل سفارش', v: '۵۰۰ عدد' },
      { k: 'حجم', v: '۸، ۱۲ و ۱۶ اونس' },
      { k: 'زمان تولید', v: '۵ تا ۷ روز کاری' },
      { k: 'چاپ', v: 'فودگرید' },
      { k: 'فایل مورد نیاز', v: 'AI / PDF / CMYK' },
    ],
    options: [
      optionGroup('volume', 'حجم', [
        { label: '۸ اونس', delta: 0 },
        { label: '۱۲ اونس', delta: 900 },
        { label: '۱۶ اونس', delta: 1700 },
      ]),
      optionGroup('wall', 'جداره', [
        { label: 'تک‌جداره', delta: 0 },
        { label: 'دوجداره', delta: 1400 },
      ]),
      optionGroup('material', 'جنس', [
        { label: 'کرافت', delta: 0 },
        { label: 'گلاسه سفید', delta: 600 },
      ]),
      optionGroup('print', 'چاپ', [
        { label: 'تکرنگ', delta: 0 },
        { label: 'دو رنگ', delta: 700 },
        { label: 'چهاررنگ', delta: 1200 },
      ]),
    ],
    tiers: [
      { min: 1000, discount: 0.07 },
      { min: 5000, discount: 0.15 },
    ],
    filesRequired: true,
    badge: 'سفارشی',
    featured: false,
    bestseller: false,
    stock: true,
    rating: 4.7,
    reviews: 14,
  },
  {
    slug: 'banner-tablighati',
    name: 'بنر تبلیغاتی',
    category: 'print',
    type: 'custom',
    price: 185000,
    unit: 'متر مربع',
    minQty: 1,
    step: 1,
    image: 'images/product-banner.jpg',
    imageAlt: 'بنر تبلیغاتی رول‌آپ در استودیو',
    gallery: ['images/product-banner.jpg', 'images/cat-print.jpg', 'images/atelier.jpg'],
    short: 'طراحی و چاپ بنر تبلیغاتی برای فروشگاه، نمایشگاه و رویداد؛ با انتخاب جنس، لمینت و پایه.',
    body: [
      'بنر تبلیغاتی پاپیروس با چاپ دیجیتال با کیفیت بالا روی بنر ۵۱۰، مشمع یا پارچه مش تولید می‌شود؛ مناسب استفاده داخلی و بیرونی.',
      'لمینت مات و براق، دوام چاپ را در برابر نور و رطوبت بالا می‌برد و رنگ‌ها را یکدست نگه می‌دارد.',
      'اگر فایل طراحی ندارید، تیم گرافیک پاپیروس طراحی بنر را با هویت برند شما انجام می‌دهد.',
    ],
    specs: [
      { k: 'جنس', v: 'بنر ۵۱۰ / مشمع / پارچه مش' },
      { k: 'واحد محاسبه', v: 'متر مربع' },
      { k: 'زمان تولید', v: '۲ تا ۴ روز کاری' },
      { k: 'چاپ', v: 'دیجیتال، CMYK' },
      { k: 'فایل مورد نیاز', v: 'AI / PDF / PSD' },
    ],
    options: [
      optionGroup('material', 'جنس', [
        { label: 'بنر ۵۱۰', delta: 0 },
        { label: 'مشمع', delta: 35000 },
        { label: 'پارچه مش', delta: 60000 },
      ]),
      optionGroup('finish', 'لمینت', [
        { label: 'بدون لمینت', delta: 0 },
        { label: 'لمینت مات', delta: 22000 },
        { label: 'لمینت براق', delta: 26000 },
      ]),
      optionGroup('base', 'پایه و نصب', [
        { label: 'بدون پایه', delta: 0 },
        { label: 'پایه رول‌آپ', delta: 950000 },
        { label: 'استند X', delta: 620000 },
      ]),
    ],
    tiers: [
      { min: 10, discount: 0.06 },
      { min: 25, discount: 0.12 },
    ],
    filesRequired: true,
    badge: 'جدید',
    featured: false,
    bestseller: false,
    stock: true,
    rating: 4.6,
    reviews: 9,
  },
  {
    slug: 'menu-restorani',
    name: 'منوی رستورانی',
    category: 'print',
    type: 'custom',
    price: 24000,
    unit: 'عدد',
    minQty: 20,
    step: 10,
    image: 'images/product-menu.jpg',
    imageAlt: 'منوی رستورانی با جلد کرافت روی میز',
    gallery: ['images/product-menu.jpg', 'images/cat-print.jpg', 'images/product-stationery.jpg'],
    short: 'طراحی و چاپ منوی رستوران و کافه با جنس، ابعاد و صحافی دلخواه؛ مقاوم در برابر رطوبت و لک.',
    body: [
      'منوی رستورانی پاپیروس روی گلاسه ۳۰۰ گرمی، کرافت یا کاغذ لمینت‌شده تولید می‌شود و برای استفاده روزمره در سالن سرویس مقاوم است.',
      'لمینت مات و براق، سطح منو را قابل شست‌وشو می‌کند؛ گزینه مناسب رستوران‌هایی که منو را روی میز نگه می‌دارند.',
      'چیدمان، عکاسی غذا و طراحی منو هم در تیم طراحی پاپیروس انجام می‌شود؛ فایل آماده را بفرستید یا سفارش طراحی بدهید.',
    ],
    specs: [
      { k: 'جنس', v: 'گلاسه ۳۰۰ / کرافت ۳۰۰ / لمینت' },
      { k: 'ابعاد', v: 'A5، A4 و A3' },
      { k: 'صحافی', v: 'منگنه، فنر، لمینت مات' },
      { k: 'زمان تولید', v: '۳ تا ۵ روز کاری' },
      { k: 'فایل مورد نیاز', v: 'AI / PDF / CMYK' },
    ],
    options: [
      optionGroup('material', 'جنس', [
        { label: 'گلاسه ۳۰۰', delta: 0 },
        { label: 'کرافت ۳۰۰', delta: 2500 },
        { label: 'لمینت مات', delta: 4200 },
      ]),
      optionGroup('size', 'ابعاد', [
        { label: 'A5', delta: -3000 },
        { label: 'A4', delta: 0 },
        { label: 'A3', delta: 4200 },
      ]),
      optionGroup('binding', 'صحافی', [
        { label: 'منگنه', delta: 0 },
        { label: 'فنر', delta: 2500 },
        { label: 'لمینت مات', delta: 1800 },
      ]),
    ],
    tiers: [
      { min: 100, discount: 0.08 },
      { min: 500, discount: 0.15 },
    ],
    filesRequired: true,
    badge: 'جدید',
    featured: false,
    bestseller: false,
    stock: true,
    rating: 4.7,
    reviews: 11,
  },
];

export const features = [
  {
    title: 'چاپ اختصاصی برند',
    description: 'از فایل طراحی تا تأیید نمونه رنگی؛ محصول با هویت برند شما تولید می‌شود.',
    icon: 'print',
  },
  {
    title: 'کیفیت ثابت مواد اولیه',
    description: 'کرافت، مقوا و کاغذ فودگرید از تأمین‌کنندگان ثابت و با گرماژ کنترل‌شده.',
    icon: 'layers',
  },
  {
    title: 'قیمت شفاف و قابل محاسبه',
    description: 'قیمت هر محصول پیش از سفارش نمایش داده می‌شود؛ بدون هزینه پنهان.',
    icon: 'tag',
  },
  {
    title: 'تحویل به‌موقع',
    description: 'زمان تولید هر محصول مشخص است و سفارش تا ساعت ۱۴ همان روز وارد صف تولید می‌شود.',
    icon: 'clock',
  },
];

export const featuresSecondary = [
  { title: 'مشاوره فنی رایگان', description: 'انتخاب جنس، گرماژ و روش چاپ مناسب با تیم فنی.', icon: 'chat' },
  { title: 'نمونه‌سازی سریع', description: 'در سفارش‌های اختصاصی، نمونه پیش از تولید انبوه.', icon: 'sparkle' },
  { title: 'ارسال سراسری', description: 'ارسال به تمام استان‌ها با بسته‌بندی ایمن.', icon: 'truck' },
  { title: 'پیگیری سفارش', description: 'وضعیت تولید و ارسال از حساب کاربری قابل مشاهده است.', icon: 'route' },
];

export const processSteps = [
  {
    title: 'انتخاب محصول و مشخصات',
    description: 'محصول را انتخاب کنید، مشخصات و تیراژ را تعیین کنید و قیمت تقریبی را ببینید.',
    meta: '۱ دقیقه',
  },
  {
    title: 'ارسال فایل یا سفارش طراحی',
    description: 'فایل آماده را بارگذاری کنید یا درخواست طراحی لوگو و بسته‌بندی بدهید.',
    meta: '۵ دقیقه',
  },
  {
    title: 'بررسی فنی و پیش‌فاکتور',
    description: 'تیم فنی فایل را بررسی می‌کند و پیش‌فاکتور نهایی برای تأیید ارسال می‌شود.',
    meta: 'حداکثر ۲۴ ساعت',
  },
  {
    title: 'تولید و تحویل',
    description: 'پس از تأیید، تولید آغاز می‌شود و سفارش با بسته‌بندی ایمن ارسال می‌گردد.',
    meta: '۵ تا ۱۰ روز کاری',
  },
];

export const printingCapabilities = [
  { title: 'چاپ افست', detail: 'مناسب تیراژ بالا با یکدستی رنگ در تمام سفارش.' },
  { title: 'چاپ دیجیتال', detail: 'مناسب تیراژ کم، نمونه‌سازی و سفارش‌های فوری.' },
  { title: 'چاپ فلکسو', detail: 'مناسب ساک دستی و جعبه با سطح چاپ محدود.' },
  { title: 'پس‌ازچاپ', detail: 'سلفون مات و براق، یووی موضعی، دایکات و برش لیزری.' },
];

export const portfolio = [
  { title: 'بسته‌بندی کافه رست', client: 'کافه رست', category: 'لیوان و جلد', image: 'images/cat-cups.jpg', year: '۱۴۰۳' },
  { title: 'ساک دستی بوتیک نُوا', client: 'بوتیک نُوا', category: 'ساک دستی', image: 'images/product-white-bag.jpg', year: '۱۴۰۳' },
  { title: 'جعبه هدیه آرکا', client: 'آرکا', category: 'جعبه ریگید', image: 'images/product-rigid-box.jpg', year: '۱۴۰۲' },
  { title: 'ست اداری دفتر معماری', client: 'استودیو ماه', category: 'ست اداری', image: 'images/product-stationery.jpg', year: '۱۴۰۲' },
  { title: 'بسته‌بندی قنادی بانو', client: 'قنادی بانو', category: 'جعبه شیرینی', image: 'images/product-bakery-box.jpg', year: '۱۴۰۳' },
  { title: 'برچسب محصولات مزرعه', client: 'مزرعه سبز', category: 'برچسب', image: 'images/product-labels.jpg', year: '۱۴۰۲' },
];

export const testimonials = [
  {
    quote: 'برای ۳۰۰۰ لیوان سفارش دادیم؛ رنگ چاپ دقیقاً همان چیزی بود که در نمونه دیدیم و تحویل هم یک روز زودتر انجام شد.',
    name: 'نگار امینی',
    role: 'مدیر کافه رست',
  },
  {
    quote: 'فرایند انتخاب جنس و روکش ساده بود. قیمت را قبل از سفارش دیدیم و هیچ هزینه‌ای بعد از پیش‌فاکتور اضافه نشد.',
    name: 'امیر کاظمی',
    role: 'بنیان‌گذار بوتیک نُوا',
  },
  {
    quote: 'تیم فنی فایل ما را بررسی کرد و قبل از تولید چند ایراد چاپی را گوشزد کرد؛ همین باعث شد دوباره سفارش بدهیم.',
    name: 'سارا مهدوی',
    role: 'مدیر برند آرکا',
  },
];

export const clients = [
  { name: 'کافه رست', service: 'لیوان کاغذی و جلد', order: '۳٬۰۰۰ لیوان چاپ اختصاصی' },
  { name: 'بوتیک نُوا', service: 'ساک دستی لوکس', order: '۱٬۲۰۰ ساک با چاپ طلاکوب' },
  { name: 'آرکا', service: 'جعبه ریگید هدیه', order: '۸۰۰ جعبه با روبان' },
  { name: 'استودیو ماه', service: 'ست اداری و کارت ویزیت', order: '۲۵۰ ست اداری' },
  { name: 'قنادی بانو', service: 'جعبه شیرینی با پنجره', order: '۲٬۴۰۰ جعبه' },
  { name: 'مزرعه سبز', service: 'برچسب محصول', order: '۱۲٬۰۰۰ برچسب' },
  { name: 'رستوران هفت‌خوان', service: 'منوی رستورانی', order: '۴۰۰ منو لمینت مات' },
  { name: 'کلینیک آرام', service: 'بنر و ست تبلیغاتی', order: '۱۲ متر بنر و استند' },
];

export const paymentGateways = [
  { id: 'zarinpal', name: 'زرین‌پال', mark: 'ZP', note: 'پرداخت مستقیم کارت‌های شتاب' },
  { id: 'saman', name: 'سامان سپ', mark: 'SEP', note: 'درگاه پرداخت الکترونیک سامان (سپ)' },
  { id: 'idpay', name: 'آیدی‌پی', mark: 'IDP', note: 'لینک پرداخت و تسویه آنی' },
];

export const posts = [
  {
    slug: 'packaging-brand-experience',
    title: 'چطور بسته‌بندی برند، تجربه مشتری را می‌سازد؟',
    excerpt:
      'بسته‌بندی فقط محافظ محصول نیست؛ اولین چیزی است که مشتری پس از باز کردن سفارش لمس می‌کند. سه تصمیم ساده که تجربه را متفاوت می‌کند.',
    category: 'بسته‌بندی',
    date: '۱۴۰۳/۰۹/۱۲',
    readingTime: 5,
    author: 'تیم پاپیروس',
    cover: 'images/blog-brand-experience.jpg',
    coverAlt: 'جعبه هدیه کرافت با روبان سبز و شاخه اکالیپتوس',
    body: [
      'وقتی مشتری بسته را باز می‌کند، اولین برداشت او از برند ساخته می‌شود؛ پیش از آنکه محصول را ببیند. جنس کاغذ، وزن جعبه و صدای باز شدن آن، همه بخشی از تجربه‌اند.',
      'انتخاب گرماژ درست، تعادل میان مقاومت و هزینه است. ساک دستی ۱۲۰ گرمی برای خریدهای سبک کافی است، اما برای بسته‌بندی هدیه یا محصول سنگین، گرماژ بالاتر و دسته طنابی حس ارزش بیشتری منتقل می‌کند.',
      'رنگ چاپ هم به اندازه طراحی مهم است. چاپ افست با یکدستی رنگ، بسته‌بندی را در تیراژ بالا حرفه‌ای نگه می‌دارد؛ در تیراژ کم، چاپ دیجیتال سریع‌تر و به‌صرفه‌تر است.',
    ],
    takeaways: [
      'گرماژ کاغذ را بر اساس وزن و نوع محصول انتخاب کنید، نه فقط قیمت.',
      'برای رنگ‌های حساس برند، نمونه فیزیکی پیش از تولید بگیرید.',
      'یک عنصر کوچک و تکرارشونده (مهر، روبان یا برچسب) حس برند را کامل می‌کند.',
    ],
  },
  {
    slug: 'kraft-paper-guide',
    title: 'راهنمای انتخاب گرماژ کاغذ برای ساک دستی',
    excerpt:
      '۱۰۰، ۱۲۰ یا ۱۵۰ گرمی؟ تفاوت گرماژها در مقاومت، حس دست و قیمت تمام‌شده ساک دستی چیست؟',
    category: 'راهنما',
    date: '۱۴۰۳/۰۸/۲۴',
    readingTime: 4,
    author: 'تیم فنی پاپیروس',
    cover: 'images/blog-kraft-paper-guide.jpg',
    coverAlt: 'نمونه کاغذهای کرافت در گرماژهای مختلف و ساک دستی کاغذی',
    body: [
      'گرماژ کاغذ، وزن یک متر مربع از آن است؛ هرچه بالاتر، کاغذ ضخیم‌تر و مقاوم‌تر. برای ساک دستی، محدوده رایج از ۱۰۰ تا ۱۵۰ گرمی است.',
      'ساک ۱۰۰ گرمی برای بوتیک‌های لباس و خریدهای سبک مناسب است. ۱۲۰ گرمی رایج‌ترین انتخاب است و برای بیشتر محصولات تعادل خوبی میان هزینه و دوام دارد.',
      'برای محصولات سنگین یا بسته‌بندی هدیه، ۱۵۰ گرمی با دسته طنابی گزینه مطمئن‌تری است. در سفارش‌های اختصاصی، ابعاد سفارشی هم با همان گرماژ قابل تولید است.',
    ],
    takeaways: [
      'تا ۳ کیلوگرم: گرماژ ۱۰۰ تا ۱۲۰ کافی است.',
      'بیش از ۳ کیلوگرم: گرماژ ۱۵۰ و دسته طنابی را انتخاب کنید.',
      'برای چاپ چهاررنگ، سطح صاف‌تر کاغذ گلاسه نتیجه بهتری می‌دهد.',
    ],
  },
  {
    slug: 'business-card-print',
    title: 'چاپ اختصاصی کارت ویزیت؛ از فایل تا تحویل',
    excerpt:
      'چه فایلی برای چاپ کارت ویزیت لازم است، چه زمانی روکش مات انتخاب کنیم و چطور رنگ نهایی را کنترل کنیم؟',
    category: 'چاپ',
    date: '۱۴۰۳/۰۷/۱۸',
    readingTime: 3,
    author: 'تیم پاپیروس',
    cover: 'images/blog-business-card-print.jpg',
    coverAlt: 'کارت ویزیت مات با نشان سبز و طلاکوب کنار ذره‌بین چاپ',
    body: [
      'برای کارت ویزیت، فایل AI یا PDF با فضای رنگی CMYK و نشانه‌گذاری برش بهترین گزینه است. حاشیه امن ۳ میلی‌متر از برش، از قطع شدن متن جلوگیری می‌کند.',
      'روکش مات ظاهر آرام و لوکس می‌دهد و اثر انگشت را کمتر نشان می‌دهد؛ روکش براق رنگ‌ها را زنده‌تر می‌کند اما در نور شدید بازتاب دارد. برای کارت‌های لوکس، یووی موضعی روی لوگو گزینه محبوبی است.',
      'پس از تأیید فایل، نمونه رنگی قابل تهیه است و تولید معمولاً ۳ تا ۵ روز کاری زمان می‌برد.',
    ],
    takeaways: [
      'فایل CMYK با حاشیه امن ۳ میلی‌متر آماده کنید.',
      'برای متن‌های ریز، فونت را به outline تبدیل کنید.',
      'روکش مات برای استفاده روزمره و براق برای نمایش رنگ مناسب‌تر است.',
    ],
  },
  {
    slug: 'restaurant-menu-design',
    title: 'منوی رستورانی: چه چیزی باعث می‌شود مشتری دوباره سفارش دهد؟',
    excerpt:
      'منو فقط لیست قیمت نیست؛ ابزار فروش است. ساختار، جنس کاغذ و عکاسی غذا سه عامل تعیین‌کننده‌اند.',
    category: 'رستوران',
    date: '۱۴۰۳/۰۶/۰۲',
    readingTime: 6,
    author: 'تیم طراحی پاپیروس',
    cover: 'images/blog-restaurant-menu-design.jpg',
    coverAlt: 'منوی رستورانی کرافت و منوی ذغالی روی میز با رومیزی سبز',
    body: [
      'مشتری معمولاً کمتر از دو دقیقه منو را می‌خواند. قرار دادن غذاهای پرسود در نگاه اول و کوتاه کردن توضیح هر آیتم، تصمیم‌گیری را ساده‌تر می‌کند.',
      'جنس منو باید با نوع سرویس هم‌خوان باشد: منوی لمینت مات برای رستوران‌های پرترافیک که منو روی میز می‌ماند، و منوی کاغذی با صحافی فنر برای کافه‌هایی که منو را دوره‌ای به‌روز می‌کنند.',
      'عکاسی حرفه‌ای غذا، نرخ انتخاب آیتم‌ها را بالا می‌برد؛ اما عکس زیاد، صفحه را شلوغ می‌کند. یک عکس اصلی برای هر بخش کافی است.',
    ],
    takeaways: [
      'آیتم‌های پرسود را در بالای هر بخش قرار دهید.',
      'برای منوی روزمره، لمینت مات و ابعاد A4 مناسب‌تر است.',
      'هر شش ماه منو را بازبینی کنید؛ قیمت‌ها و فصل‌ها تغییر می‌کنند.',
    ],
  },
];

export const seo = {
  // Tokens from Google Search Console / Bing Webmaster Tools. Paste them in
  // before the final deploy; the build writes them into the page <head>.
  googleVerification: '',
  bingVerification: '',
};

export const faqs = [
  {
    group: 'سفارش',
    items: [
      {
        q: 'حداقل تعداد سفارش چقدر است؟',
        a: 'حداقل تعداد در هر محصول متفاوت است و در صفحه محصول نمایش داده می‌شود؛ از ۱ عدد برای محصولات آماده تا ۱۰۰ عدد برای ساک دستی اختصاصی.',
      },
      {
        q: 'می‌توانم قبل از سفارش نمونه بگیرم؟',
        a: 'بله. در سفارش‌های اختصاصی، پس از بررسی فایل، نمونه چاپی ارسال می‌شود. هزینه نمونه در سفارش نهایی محاسبه می‌شود.',
      },
      {
        q: 'سفارش را چطور پیگیری کنم؟',
        a: 'با ورود به حساب کاربری و بخش «پیگیری سفارش»، وضعیت تولید و ارسال هر سفارش قابل مشاهده است. کد رهگیری پستی پس از ارسال ثبت می‌شود.',
      },
    ],
  },
  {
    group: 'چاپ و فایل',
    items: [
      {
        q: 'فایل طراحی باید در چه قالبی باشد؟',
        a: 'فایل AI، PDF یا PSD با فضای رنگی CMYK و نشانه‌گذاری برش. برای جعبه‌ها، فایل dieline الزامی است.',
      },
      {
        q: 'اگر فایل طراحی نداشته باشم چه می‌شود؟',
        a: 'تیم طراحی پاپیروس می‌تواند طراحی بسته‌بندی و ست اداری را انجام دهد؛ هزینه طراحی پیش از شروع کار اعلام می‌شود.',
      },
      {
        q: 'رنگ چاپ با نمونه من چقدر تفاوت دارد؟',
        a: 'چاپ افست معمولاً تا ۵ درصد با نمایشگر اختلاف رنگ دارد. برای رنگ‌های حساس، نمونه رنگی فیزیکی توصیه می‌شود.',
      },
    ],
  },
  {
    group: 'ارسال',
    items: [
      {
        q: 'ارسال چند روز طول می‌کشد؟',
        a: 'زمان تولید در هر محصول مشخص است. ارسال تهران ۱ روز کاری و شهرستان‌ها ۲ تا ۴ روز کاری است.',
      },
      {
        q: 'هزینه ارسال چقدر است؟',
        a: 'هزینه ارسال بر اساس وزن و مقصد محاسبه می‌شود و در صفحه تسویه‌حساب نمایش داده می‌شود. سفارش‌های بالای ۵ میلیون تومان ارسال رایگان دارند.',
      },
      {
        q: 'امکان تحویل حضوری وجود دارد؟',
        a: 'بله، تحویل از کارگاه چهاردانگه یا دفتر ولیعصر با هماهنگی قبلی امکان‌پذیر است.',
      },
    ],
  },
  {
    group: 'پرداخت',
    items: [
      {
        q: 'روش‌های پرداخت کدام‌اند؟',
        a: 'پرداخت آنلاین با تمام کارت‌های شتاب، کارت به کارت و برای سفارش‌های سازمانی، پرداخت اعتباری با پیش‌فاکتور.',
      },
      {
        q: 'آیا پیش‌پرداخت لازم است؟',
        a: 'برای سفارش‌های آماده، پرداخت کامل. برای سفارش‌های اختصاصی، ۵۰ درصد پیش‌پرداخت و مانده پیش از ارسال.',
      },
      {
        q: 'فاکتور رسمی صادر می‌شود؟',
        a: 'بله، برای اشخاص حقوقی فاکتور رسمی با درج اطلاعات شرکت صادر می‌شود. کافی است در تسویه‌حساب گزینه فاکتور رسمی را انتخاب کنید.',
      },
    ],
  },
];

export const provinces = [
  'تهران',
  'البرز',
  'اصفهان',
  'خراسان رضوی',
  'فارس',
  'آذربایجان شرقی',
  'آذربایجان غربی',
  'خوزستان',
  'گیلان',
  'مازندران',
  'قم',
  'کرمان',
  'یزد',
  'کرمانشاه',
  'هرمزگان',
  'سایر استان‌ها',
];

export const deliveryMethods = [
  {
    id: 'post',
    title: 'پست پیشتاز',
    description: 'ارسال به تمام شهرها، ۲ تا ۴ روز کاری',
    price: 180000,
    freeOver: true,
  },
  {
    id: 'tipax',
    title: 'باربری / تیپاکس',
    description: 'مناسب سفارش‌های حجیم و سنگین، ۱ تا ۳ روز کاری',
    price: 320000,
    freeOver: true,
  },
  {
    id: 'tehran',
    title: 'پیک تهران',
    description: 'تحویل همان‌روز یا روز بعد در تهران',
    price: 90000,
    freeOver: false,
  },
  {
    id: 'pickup',
    title: 'تحویل حضوری از کارگاه',
    description: 'چهاردانگه، با هماهنگی قبلی',
    price: 0,
    freeOver: false,
  },
];

export const orders = [
  {
    id: 'PAP-10482',
    date: '۱۴۰۳/۰۸/۱۲',
    status: 'in-production',
    statusLabel: 'در حال تولید',
    total: 4620000,
    items: [
      { name: 'ساک دستی چاپ اختصاصی', qty: 200, options: 'کرافت ۱۵۰ گرمی / متوسط / دسته طنابی / چهاررنگ', price: 21000 },
      { name: 'لیوان کاغذی دوجداره', qty: 100, options: 'بسته ۵۰ عددی', price: 4800 },
    ],
    tracking: [
      { title: 'ثبت سفارش', date: '۱۴۰۳/۰۸/۱۲', done: true },
      { title: 'تأیید فایل و پیش‌فاکتور', date: '۱۴۰۳/۰۸/۱۲', done: true },
      { title: 'در حال تولید', date: '۱۴۰۳/۰۸/۱۳', done: true, current: true },
      { title: 'ارسال', date: '—', done: false },
      { title: 'تحویل', date: '—', done: false },
    ],
  },
  {
    id: 'PAP-10311',
    date: '۱۴۰۳/۰۷/۲۸',
    status: 'delivered',
    statusLabel: 'تحویل شده',
    total: 2150000,
    items: [{ name: 'جعبه ریگید لوکس', qty: 20, options: 'روکش مات / درب مغناطیسی', price: 98000 }],
    tracking: [
      { title: 'ثبت سفارش', date: '۱۴۰۳/۰۷/۲۸', done: true },
      { title: 'تأیید فایل و پیش‌فاکتور', date: '۱۴۰۳/۰۷/۲۸', done: true },
      { title: 'در حال تولید', date: '۱۴۰۳/۰۷/۲۹', done: true },
      { title: 'ارسال', date: '۱۴۰۳/۰۸/۰۲', done: true },
      { title: 'تحویل', date: '۱۴۰۳/۰۸/۰۴', done: true },
    ],
  },
  {
    id: 'PAP-10209',
    date: '۱۴۰۳/۰۶/۰۵',
    status: 'cancelled',
    statusLabel: 'لغو شده',
    total: 890000,
    items: [{ name: 'لیوان کاغذی کرافت', qty: 200, options: '۸ اونس', price: 3200 }],
    tracking: [
      { title: 'ثبت سفارش', date: '۱۴۰۳/۰۶/۰۵', done: true },
      { title: 'لغو توسط مشتری', date: '۱۴۰۳/۰۶/۰۵', done: true },
    ],
  },
];

/* ------------------------------------------------------- derived fields */

categories.forEach((category) => {
  const inCategory = products.filter((product) => product.category === category.slug);
  category.url = `${category.slug}.html`;
  category.productCount = inCategory.length;
  category.productCountLabel = `${faNum(inCategory.length)} محصول`;
  category.fromLabel = `${money(category.from)} تومان`;
  category.minPrice = Math.min(...inCategory.map((product) => product.price));
  category.minPriceLabel = money(category.minPrice);
});

products.forEach((product) => {
  const category = categories.find((item) => item.slug === product.category);
  product.options = product.options.map((group) => ({
    ...group,
    choices: group.choices.map((choice) => ({
      ...choice,
      deltaLabel:
        choice.delta === 0
          ? ''
          : `${choice.delta > 0 ? '+' : '−'}${money(Math.abs(choice.delta))}`,
      selected: false,
    })),
  }));
  product.url = `product-${product.slug}.html`;
  product.categoryName = category.name;
  product.categoryShort = category.shortName;
  product.categoryUrl = category.url;
  product.url = `product-${product.slug}.html`;
  product.typeLabel = product.type === 'custom' ? 'چاپ اختصاصی' : 'آماده ارسال';
  product.priceLabel = money(product.price);
  product.priceWithUnit = `${money(product.price)} تومان`;
  product.minQtyLabel = `حداقل ${faNum(product.minQty)} ${product.unit}`;
  product.stockLabel = product.stock ? 'موجود در انبار' : 'ناموجود';
  product.stockState = product.stock ? 'in' : 'out';
  product.galleryImages = product.gallery.map((source, index) => ({
    src: source,
    alt: `${product.name} — تصویر ${faNum(index + 1)}`,
  }));
  product.specsRows = product.specs;
  product.hasOptions = product.options.length > 0;
  product.startingLabel = product.type === 'custom' ? 'شروع از' : 'قیمت هر ' + product.unit;
  product.minTotalLabel = `${money(product.price * product.minQty)} تومان`;
  const production = product.specs.find((spec) => spec.k === 'زمان تولید');
  product.productionTime = production ? production.v : '—';
  product.tierLabel = product.tiers ? `تخفیف تیراژ تا ${faNum(Math.round(Math.max(...product.tiers.map((tier) => tier.discount)) * 100))}٪` : '';
  product.ratingLabel = new Intl.NumberFormat('fa-IR', { minimumFractionDigits: 1 }).format(product.rating);
  product.reviewsLabel = `${faNum(product.reviews)} نظر`;
});

processSteps.forEach((step, index) => {
  step.number = faNum(index + 1);
});

testimonials.forEach((testimonial) => {
  testimonial.initial = testimonial.name.trim().charAt(0);
});

posts.forEach((post) => {
  post.url = `blog-${post.slug}.html`;
  post.readingLabel = `${faNum(post.readingTime)} دقیقه مطالعه`;
});

clients.forEach((client) => {
  client.initial = client.name.trim().charAt(0);
});

deliveryMethods.forEach((method) => {
  method.priceLabel = method.price === 0 ? 'رایگان' : `${money(method.price)} تومان`;
  method.freeOverLabel = method.freeOver ? 'برای سفارش‌های بالای ۵ میلیون تومان رایگان' : '';
});

orders.forEach((order) => {
  order.totalLabel = `${money(order.total)} تومان`;
  order.itemCount = order.items.reduce((sum, item) => sum + item.qty, 0);
  order.itemCountLabel = `${faNum(order.itemCount)} عدد`;
  order.items.forEach((item) => {
    item.priceLabel = money(item.price);
    item.lineLabel = `${money(item.price * item.qty)} تومان`;
    item.qtyLabel = faNum(item.qty);
  });
  order.statusTone =
    order.status === 'delivered' ? 'success' : order.status === 'cancelled' ? 'muted' : 'progress';
});

export const featuredProducts = products.filter((product) => product.featured);
export const bestsellers = products.filter((product) => product.bestseller);
export const relatedProducts = (product) =>
  products.filter((item) => item.category === product.category && item.slug !== product.slug).slice(0, 3);
export const designServices = products.filter((product) =>
  ['cart-visit', 'banner-tablighati', 'menu-restorani'].includes(product.slug),
);

export const namad = {
  status: 'active',
  statusLabel: 'فعال',
  code: '۷۳۴۵۹۱۲',
  codeValue: '7345912',
  sealId: '1246084',
  issuedAt: '۱۴۰۲/۰۵/۱۸',
  expiresAt: '۱۴۰۵/۰۵/۱۸',
  holder: 'پاپیروس — چاپ و بسته‌بندی',
  link: 'https://trustseal.enamad.ir/',
};
