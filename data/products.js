// ---------------------------------------------------------------
// Product Categories
// ---------------------------------------------------------------

export const categories = [
  { id: 'all', label: 'All Products', emoji: '🛍️' },
  { id: 'electronics', label: 'Electronics', emoji: '📺' },
  { id: 'home-appliances', label: 'Home Appliances', emoji: '🏠' },
  { id: 'kitchen-appliances', label: 'Kitchen Appliances', emoji: '🍳' },
  { id: 'mobile-accessories', label: 'Mobile & Accessories', emoji: '📱' },
  { id: 'other-products', label: 'Other Products', emoji: '✨' },
];

// ---------------------------------------------------------------
// Products - Static Data File
// नया Product जोड़ने के लिए नीचे एक object जोड़ें और
// public/images/ में उसकी image रखें।
//
// किसी भी Product की Price यहाँ नहीं रखी जाती।
// ---------------------------------------------------------------

export const products = [
  // ------------------------- Electronics -------------------------
  {
    id: 1,
    name: 'Full HD LED Television 43 inch',
    category: 'electronics',
    image: '/images/full-hd-led-television.jpg',
    description:
      '43 inch Full HD LED Television जिसमें साफ़ और चमकदार तस्वीर, बेहतरीन साउंड और HDMI, USB जैसे सभी ज़रूरी पोर्ट मिलते हैं। घर के लिविंग रूम और दुकान दोनों के लिए उपयुक्त।',
    features: ['Full HD 1080p Display', 'HDMI & USB Ports', 'Wide Viewing Angle', 'Energy Saving Mode'],
  },
  {
    id: 2,
    name: 'Bluetooth Soundbar 60W',
    category: 'electronics',
    image: '/images/bluetooth-soundbar.jpg',
    description:
      'पतली और आधुनिक डिज़ाइन वाला Bluetooth Soundbar जो TV और Mobile के साथ आसानी से कनेक्ट होता है। गानों और फिल्मों के लिए दमदार बेस मिलता है।',
    features: ['60W Output', 'Bluetooth Connectivity', 'Remote Control', 'Aux & USB Support'],
  },
  {
    id: 3,
    name: 'Portable Wireless Speaker',
    category: 'electronics',
    image: '/images/portable-wireless-speaker.jpg',
    description:
      'चार्जेबल पोर्टेबल वायरलेस स्पीकर जिसे आप घर, ऑफिस या बाहर कहीं भी ले जा सकते हैं। कंपनी बजन के साथ क्रिस्टल क्लियर साउंड।',
    features: ['Long Battery Life', 'Deep Bass', 'Splash Proof', 'Hands-free Calling'],
  },
  {
    id: 4,
    name: 'CCTV Security Camera Kit',
    category: 'electronics',
    image: '/images/cctv-security-camera.jpg',
    description:
      'दुकान, घर और ऑफिस की सुरक्षा के लिए CCTV Camera किट। दिन-रात साफ़ रिकॉर्डिंग और मोबाइल से देखने की सुविधा।',
    features: ['Night Vision', 'Mobile Viewing', 'Motion Detection', 'HD Recording'],
  },

  // ---------------------- Home Appliances ------------------------
  {
    id: 5,
    name: 'High Speed Ceiling Fan 1200 mm',
    category: 'home-appliances',
    image: '/images/ceiling-fan.jpg',
    description:
      'तेज़ हवा देने वाला ऊर्जा-कुशल Ceiling Fan। मज़बूत मोटर के कारण लंबे समय तक शांत चलता है और कम बिजली खर्च करता है।',
    features: ['1200 mm Sweep', 'Low Noise Motor', 'Energy Efficient', 'Rust Proof Blades'],
  },
  {
    id: 6,
    name: 'Air Cooler 55 Litre',
    category: 'home-appliances',
    image: '/images/air-cooler.jpg',
    description:
      'गर्मी से राहत के लिए बड़ी 55 लीटर क्षमता वाला एयर कूलर। हनीकॉम्ब पैड और बड़े पहियों के साथ आसानी से कमरे में घूमाया जा सकता है।',
    features: ['55 Litre Tank', 'Honeycomb Pads', 'Cool & Swing Mode', 'Castor Wheels'],
  },
  {
    id: 7,
    name: 'Dry & Wet Vacuum Cleaner',
    category: 'home-appliances',
    image: '/images/vacuum-cleaner.jpg',
    description:
      'धूल और गीली गंदगी दोनों साफ़ करने वाला शक्तिशाली वैक्यूम क्लीनर। घर, दुकान और ऑफिस की सफ़ाई के लिए उपयोगी।',
    features: ['Dry & Wet Cleaning', 'Strong Suction', 'Washable Filter', 'Long Cable'],
  },
  {
    id: 8,
    name: 'RO Water Purifier 7 Stage',
    category: 'home-appliances',
    image: '/images/water-purifier.jpg',
    description:
      'सात-स्तरीय RO वाटर प्यूरिफ़ायर जो पानी की अशुद्धियों को हटाकर साफ़ और सुरक्षित पीने का पानी देता है।',
    features: ['7 Stage Purification', 'RO + UV Technology', 'Storage Tank', 'Filter Change Alert'],
  },
  {
    id: 9,
    name: 'Room Heater 2000W',
    category: 'home-appliances',
    image: '/images/room-heater.jpg',
    description:
      'सर्दियों के लिए तेज़ गर्मी देने वाला रूम हीटर। ओवरहीट सुरक्षा के साथ दो हीटिंग मोड उपलब्ध हैं।',
    features: ['2000W Power', 'Two Heat Settings', 'Overheat Protection', 'Compact Design'],
  },

  // -------------------- Kitchen Appliances -----------------------
  {
    id: 10,
    name: 'Mixer Grinder 750W 3 Jars',
    category: 'kitchen-appliances',
    image: '/images/mixer-grinder.jpg',
    description:
      'रोज़मर्रा के रसोई के काम के लिए शक्तिशाली 750 वाट मिक्सी ग्राइंडर। तीन स्टेनलेस स्टील जार के साथ, मसाले और बैटर आसानी से तैयार करें।',
    features: ['750W Motor', '3 Stainless Steel Jars', 'Overload Protection', 'Speed Control Knob'],
  },
  {
    id: 11,
    name: 'Pressure Cooker 5 Litre',
    category: 'kitchen-appliances',
    image: '/images/pressure-cooker.jpg',
    description:
      'मज़बूत एल्युमिनियम बॉडी वाला 5 लीटर प्रेशर कुकर, जो जल्दी खाना पकाने के साथ सुरक्षित भी है। इंडक्शन और गैस दोनों पर उपयोगी।',
    features: ['5 Litre Capacity', 'Induction Friendly', 'Safety Valve', 'Strong Handle'],
  },
  {
    id: 12,
    name: 'Microwave Oven 20 Litre',
    category: 'kitchen-appliances',
    image: '/images/microwave-oven.jpg',
    description:
      '20 लीटर क्षमता वाला माइक्रोवेव ओवन जिसमें भोजन गर्म करना, बेक करना और डीफ़्रॉस्ट करना आसान है। टच कंट्रोल के साथ।',
    features: ['20 Litre Capacity', '7 Auto Cook Menus', 'Defrost Function', 'Child Lock'],
  },
  {
    id: 13,
    name: 'Electric Kettle 1.5 Litre',
    category: 'kitchen-appliances',
    image: '/images/electric-kettle.jpg',
    description:
      'दो मिनट में पानी उबालने वाला स्टेनलेस स्टील इलेक्ट्रिक केतली। चाय, कॉफ़ी या तेज़ काम के लिए बेहद उपयोगी।',
    features: ['1.5 Litre Capacity', 'Stainless Steel Body', 'Auto Cut-off', 'Boil-Dry Protection'],
  },
  {
    id: 14,
    name: 'Gas Stove 2 Burner Toughened Glass',
    category: 'kitchen-appliances',
    image: '/images/gas-stove.jpg',
    description:
      'सुंदर टफ़न्ड ग्लास बॉडी वाला 2 बर्नर गैस चूल्हा। ब्रास बर्नर के साथ आसान सफ़ाई और टिकाऊ परिणाम।',
    features: ['Toughened Glass Top', 'Brass Burners', 'Anti-Skid Feet', 'Easy to Clean'],
  },
  {
    id: 25,
    name: 'JBJ Induction Cooktop 2000W',
    category: 'kitchen-appliances',
    image: '/images/induction-cooktop.jpg',
    description:
      'JBJ कंपनी का 2000 वाट इंडक्शन कुकटॉप – टच पैनल और 8 प्रीसेट मेन्यू के साथ। चंद मिनटों में दूध, पानी या खाना गर्म, ऑटो कट-ऑफ सेफ़्टी और कम बिजली खर्च।',
    features: ['2000W Fast Heating', 'Touch Control Panel', '8 Cooking Presets', 'Auto Cut-off Safety'],
  },

  // ------------------ Mobile & Accessories ----------------------
  {
    id: 15,
    name: '5G Smartphone 128 GB',
    category: 'mobile-accessories',
    image: '/images/5g-smartphone.jpg',
    description:
      'तेज़ 5G स्पीड, बड़ी स्टोरेज और चमकदार डिस्प्ले वाला स्मार्टफ़ोन। दिनभर चलने वाली बैटरी के साथ बेहतरीन कैमरा।',
    features: ['5G Ready', '128 GB Storage', 'High Refresh Rate Display', 'Fast Charging'],
  },
  {
    id: 16,
    name: 'Power Bank 20000 mAh',
    category: 'mobile-accessories',
    image: '/images/power-bank.jpg',
    description:
      '20000 mAh की बड़ी क्षमता वाला पावर बैंक, जो एक साथ दो डिवाइस चार्ज कर सकता है। यात्रा के लिए आदर्श।',
    features: ['20000 mAh Capacity', 'Dual Output', 'Fast Charging', 'LED Indicator'],
  },
  {
    id: 17,
    name: 'Fast Charger 33W with Cable',
    category: 'mobile-accessories',
    image: '/images/fast-charger.jpg',
    description:
      '33 वाट फ़ास्ट चार्जर जो आपके मोबाइल को बहुत जल्दी फुल कर देता है। सुरक्षित चार्जिंग के लिए ओवर-वोल्टेज प्रोटेक्शन।',
    features: ['33W Fast Output', 'Multi Protection', 'USB Cable Included', 'Compact Size'],
  },
  {
    id: 18,
    name: 'Wireless Earbuds with Mic',
    category: 'mobile-accessories',
    image: '/images/wireless-earbuds.jpg',
    description:
      'हल्के और आरामदायक वायरलेस इयरबड्स, जिनमें साफ़ कॉलिंग के लिए नॉइज़ कैंसिलिंग माइक है। चार्जिंग केस के साथ।',
    features: ['Crystal Clear Calls', 'Touch Controls', 'Charging Case', 'Water Resistant'],
  },
  {
    id: 19,
    name: 'Mobile Cover & Tempered Glass Combo',
    category: 'mobile-accessories',
    image: '/images/mobile-cover-tempered-glass.jpg',
    description:
      'आपके मोबाइल मॉडल के अनुसार सुरक्षात्मक कवर और टेम्पर्ड ग्लास का कॉम्बो। स्क्रीन और बॉडी दोनों को प्रोटेक्शन।',
    features: ['Shockproof Cover', '9H Tempered Glass', 'Bubble Free Fit', 'Multiple Models'],
  },

  // ---------------------- Other Products -------------------------
  {
    id: 20,
    name: 'Solar Panel 125 Watt',
    category: 'other-products',
    image: '/images/solar-panel.jpg',
    description:
      'रोशनी को बिजली में बदलने वाला मज़बूत 125 वाट सोलर पैनल। घर, दुकान और खेत के लिए उपयोगी, मौसम से मज़बूत।',
    features: ['125 Watt Power', 'Weather Resistant', 'Easy Installation', 'Long Life'],
  },
  {
    id: 21,
    name: 'Inverter Battery 150 Ah',
    category: 'other-products',
    image: '/images/inverter-battery.jpg',
    description:
      'लंबे बैकअप के लिए 150 Ah इन्वर्टर बैटरी। कम रखरखाव और ज़्यादा चार्जिंग क्षमता के साथ घर की बिजली समस्या का समाधान।',
    features: ['150 Ah Capacity', 'Long Backup', 'Low Maintenance', '24x7 Support'],
  },
  {
    id: 22,
    name: 'Aluminium Folding Ladder',
    category: 'other-products',
    image: '/images/aluminium-ladder.jpg',
    description:
      'हल्का और मज़बूत एल्युमिनियम फ़ोल्डिंग लैडर, जिसे आसानी से मोड़कर रखा जा सकता है। दुकान और घर दोनों के लिए उपयोगी।',
    features: ['Lightweight Aluminium', 'Anti-Slip Steps', 'Folding Design', 'Sturdy Build'],
  },
  {
    id: 23,
    name: 'Modular Storage Containers Set',
    category: 'other-products',
    image: '/images/storage-containers.jpg',
    description:
      'साफ़-सुथरे रखरखाव के लिए मॉड्यूलर स्टोरेज कंटेनर्स का सेट। किचन से लेकर दुकान तक हर जगह उपयोगी।',
    features: ['Air Tight Lids', 'Stackable Design', 'Food Grade Material', 'Set of 6'],
  },
  {
    id: 24,
    name: 'Rechargeable LED Emergency Light',
    category: 'other-products',
    image: '/images/led-emergency-light.jpg',
    description:
      'बिजली जाने पर काम आने वाली रिचार्जेबल एलईडी इमरजेंसी लाइट। लंबी बैटरी लाइफ़ और ब्राइट लाइटिंग के साथ।',
    features: ['Rechargeable Battery', 'Bright LED Panel', 'Wall Mountable', 'Long Backup'],
  },
];

// Product को category के अनुसार गिनने के लिए helper
export function getCategoryCount(categoryId) {
  if (categoryId === 'all') return products.length;
  return products.filter((p) => p.category === categoryId).length;
}

// Product ID से category label निकालने के लिए helper
export function getCategoryLabel(categoryId) {
  const found = categories.find((c) => c.id === categoryId);
  return found ? found.label : 'Other Products';
}
