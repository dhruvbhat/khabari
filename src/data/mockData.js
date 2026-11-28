// src/data/mockData.js
// Mock train data for Khabari — Mumbai Western/Central locals + Telangana/Dakshin/Chennai/Tamil Nadu expresses
// All aliases include Latin, Devanagari, and Telugu script variants.

export const MOCK_TRAINS = [
  {
    id: "borivali_fast",
    type: "local",
    subtype: "fast",
    name: "Borivali Fast",
    number: null,
    destination: "Borivali",
    line: "Western",
    platform: 2,
    delayMinutes: 0,
    status: "on_time",
    stops: [
      "Churchgate", "Marine Lines", "Charni Road", "Grant Road",
      "Mumbai Central", "Mahalaxmi", "Lower Parel", "Elphinstone Road",
      "Dadar", "Matunga Road", "Mahim", "Bandra", "Khar Road",
      "Santacruz", "Vile Parle", "Andheri", "Jogeshwari", "Goregaon",
      "Malad", "Kandivali", "Borivali"
    ],
    aliases: {
      latin: [
        "borivali fast", "borivali fast local", "fast borivali",
        "borivli fast", "borivali phast", "borivli phast",
        "borivali fast train", "borivali f", "borivaali fast"
      ],
      devanagari: [
        "बोरीवली फास्ट", "बोरीवली फ़ास्ट", "बोरिवली फास्ट",
        "बोरीवली फास्ट लोकल", "बोरिवली फ़ास्ट"
      ],
      telugu: [
        "బొరివలి ఫాస్ట్", "బొరీవలి ఫాస్ట్", "బోరివలి ఫాస్ట్"
      ]
    }
  },
  {
    id: "borivali_slow",
    type: "local",
    subtype: "slow",
    name: "Borivali Slow",
    number: null,
    destination: "Borivali",
    line: "Western",
    platform: 1,
    delayMinutes: 2,
    status: "on_time",
    stops: [
      "Churchgate", "Marine Lines", "Charni Road", "Grant Road",
      "Mumbai Central", "Mahalaxmi", "Lower Parel", "Elphinstone Road",
      "Dadar", "Matunga Road", "Mahim", "Bandra", "Khar Road",
      "Santacruz", "Vile Parle", "Andheri", "Jogeshwari", "Ram Mandir",
      "Goregaon", "Aarey", "Malad", "Kandivali", "Borivali"
    ],
    aliases: {
      latin: [
        "borivali slow", "borivali slow local", "slow borivali",
        "borivli slow", "borivali sl", "borivaali slow",
        "borivali sadharan", "borivali ordinary"
      ],
      devanagari: [
        "बोरीवली स्लो", "बोरीवली स्लो लोकल", "बोरिवली स्लो",
        "बोरीवली साधारण", "बोरिवली साधारण"
      ],
      telugu: [
        "బొరివలి స్లో", "బొరీవలి స్లో", "బోరివలి స్లో"
      ]
    }
  },
  {
    id: "virar_fast",
    type: "local",
    subtype: "fast",
    name: "Virar Fast",
    number: null,
    destination: "Virar",
    line: "Western",
    platform: 4,
    delayMinutes: 0,
    status: "on_time",
    stops: [
      "Churchgate", "Mumbai Central", "Dadar", "Bandra",
      "Andheri", "Borivali", "Vasai Road", "Nallasopara", "Virar"
    ],
    aliases: {
      latin: [
        "virar fast", "virar fast local", "fast virar",
        "viraaar fast", "virar phast", "viraar fast",
        "virar f", "virar fast train"
      ],
      devanagari: [
        "विरार फास्ट", "विरार फ़ास्ट", "विरार फास्ट लोकल",
        "विरार फास्ट ट्रेन"
      ],
      telugu: [
        "విరార్ ఫాస్ట్", "వీరార్ ఫాస్ట్", "విరార్ ఫాస్ట్ లోకల్"
      ]
    }
  },
  {
    id: "churchgate_slow",
    type: "local",
    subtype: "slow",
    name: "Churchgate Slow",
    number: null,
    destination: "Churchgate",
    line: "Western",
    platform: 3,
    delayMinutes: 5,
    status: "delayed",
    stops: [
      "Borivali", "Kandivali", "Malad", "Goregaon", "Jogeshwari",
      "Andheri", "Vile Parle", "Santacruz", "Khar Road", "Bandra",
      "Mahim", "Matunga Road", "Dadar", "Elphinstone Road",
      "Lower Parel", "Mahalaxmi", "Mumbai Central", "Grant Road",
      "Charni Road", "Marine Lines", "Churchgate"
    ],
    aliases: {
      latin: [
        "churchgate slow", "churchgate slow local", "slow churchgate",
        "church gate slow", "charchgate slow",
        "churchgate sadharan", "churchgate sl"
      ],
      devanagari: [
        "चर्चगेट स्लो", "चर्चगेट स्लो लोकल", "चर्चगेट साधारण",
        "चर्चगेट स्लो ट्रेन"
      ],
      telugu: [
        "చర్చ్‌గేట్ స్లో", "చర్చ్‌గేట్ స్లో లోకల్", "చర్చ్‌గేట్ స్లో"
      ]
    }
  },
  {
    id: "churchgate_fast",
    type: "local",
    subtype: "fast",
    name: "Churchgate Fast",
    number: null,
    destination: "Churchgate",
    line: "Western",
    platform: 4,
    delayMinutes: 0,
    status: "on_time",
    stops: ["Borivali", "Andheri", "Bandra", "Dadar", "Mumbai Central", "Churchgate"],
    aliases: {
      latin: ["churchgate fast", "churchgate fast local", "fast churchgate", "church gate fast", "charchgate fast", "churchgate phast"],
      devanagari: ["चर्चगेट फास्ट", "चर्चगेट फ़ास्ट", "चर्चगेट फास्ट लोकल"],
      telugu: ["చర్చ్‌గేట్ ఫాస్ట్"]
    }
  },
  {
    id: "csmt_fast",
    type: "local",
    subtype: "fast",
    name: "CSMT Fast",
    number: null,
    destination: "CSMT",
    line: "Central",
    platform: 4,
    delayMinutes: 0,
    status: "on_time",
    stops: ["Kalyan", "Dombivli", "Thane", "Ghatkopar", "Kurla", "Dadar", "Byculla", "CSMT"],
    aliases: {
      latin: ["csmt fast", "csmt fast local", "fast csmt", "cst fast", "csmt phast"],
      devanagari: ["सीएसएमटी फास्ट", "सीएसएमटी फास्ट लोकल", "सीएसटी फास्ट"],
      telugu: ["సీఎస్ఎంటీ ఫాస్ట్"]
    }
  },
  {
    id: "csmt_slow",
    type: "local",
    subtype: "slow",
    name: "CSMT Slow",
    number: null,
    destination: "CSMT",
    line: "Central",
    platform: 1,
    delayMinutes: 0,
    status: "on_time",
    stops: ["Kalyan", "Thakurli", "Dombivli", "Diva", "Mumbra", "Kalwa", "Thane", "Mulund", "Nahur", "Bhandup", "Kanjur Marg", "Vikhroli", "Ghatkopar", "Vidyavihar", "Kurla", "Sion", "Matunga", "Dadar", "Parel", "Currey Road", "Chinchpokli", "Byculla", "Sandhurst Road", "Masjid", "CSMT"],
    aliases: {
      latin: ["csmt slow", "csmt slow local", "slow csmt", "cst slow"],
      devanagari: ["सीएसएमटी स्लो", "सीएसएमटी स्लो लोकल", "सीएसटी स्लो"],
      telugu: ["సీఎస్ఎంటీ స్లో"]
    }
  },
  {
    id: "telangana_express",
    type: "express",
    subtype: null,
    name: "Telangana Express",
    number: "12723",
    destination: "Hyderabad Deccan",
    line: "Central",
    platform: 7,
    delayMinutes: 0,
    status: "on_time",
    stops: [
      "Mumbai CSMT", "Dadar", "Thane", "Kalyan", "Pune",
      "Solapur", "Gulbarga", "Secunderabad", "Hyderabad Deccan"
    ],
    aliases: {
      latin: [
        "telangana express", "telangana exp", "12723",
        "tilangana express", "telangana", "tilangana",
        "telangana express train", "hyderabad express",
        "telegana express", "telangaana express"
      ],
      devanagari: [
        "तेलंगाना एक्सप्रेस", "तेलंगाना एक्स", "तेलंगाना",
        "तिलंगाना एक्सप्रेस", "१२७२३"
      ],
      telugu: [
        "తెలంగాణ ఎక్స్‌ప్రెస్", "తెలంగాణ ఎక్స్‌ప్రెస్ రైలు",
        "నా ట్రైన్ తెలంగాణ ఎక్స్‌ప్రెస్", "తెలంగాణ",
        "నా తెలంగాణ ఎక్స్‌ప్రెస్", "12723"
      ]
    }
  },
  {
    id: "dakshin_express",
    type: "express",
    subtype: null,
    name: "Dakshin Express",
    number: "12721",
    destination: "Hazrat Nizamuddin",
    line: "Central",
    platform: 9,
    delayMinutes: 10,
    status: "delayed",
    stops: [
      "Mumbai CSMT", "Dadar", "Thane", "Nashik Road", "Manmad",
      "Jalgaon", "Bhusaval", "Itarsi", "Bhopal", "Jhansi",
      "Agra Cantt", "Mathura", "Hazrat Nizamuddin"
    ],
    aliases: {
      latin: [
        "dakshin express", "dakshin exp", "12721",
        "daksin express", "dakshan express", "dakshin",
        "nizamuddin express", "dakshin express train"
      ],
      devanagari: [
        "दक्षिण एक्सप्रेस", "दक्षिण एक्स", "दक्षिण",
        "दकशिन एक्सप्रेस", "१२७२१"
      ],
      telugu: [
        "దక్షిణ్ ఎక్స్‌ప్రెస్", "దక్షిణ్ ఎక్స్‌ప్రెస్ రైలు",
        "దక్షిణ్", "12721"
      ]
    }
  },
  {
    id: "chennai_express",
    type: "express",
    subtype: null,
    name: "Chennai Express",
    number: "12163",
    destination: "Chennai",
    line: "Central",
    platform: 3,
    delayMinutes: 0,
    status: "on_time",
    stops: ["Dadar", "Kalyan", "Pune", "Solapur", "Wadi", "Guntakal", "Renigunta", "Arakkonam", "Chennai"],
    aliases: {
      latin: ["chennai express", "chennai exp", "chennai egmore express", "chenai express", "12163"],
      devanagari: ["चेन्नई एक्सप्रेस", "चेन्नई एक्स", "चेन्नै एक्सप्रेस", "१२१६३"],
      telugu: ["చెన్నై ఎక్స్‌ప్రెస్"],
      tamil: ["சென்னை எக்ஸ்பிரஸ்", "சென்னை விரைவு"]
    }
  },
  {
    id: "tamil_nadu_express",
    type: "express",
    subtype: null,
    name: "Tamil Nadu Express",
    number: "12621",
    destination: "New Delhi",
    line: "Central",
    platform: 5,
    delayMinutes: 0,
    status: "on_time",
    stops: ["Chennai", "Vijayawada", "Warangal", "Nagpur", "Bhopal", "Jhansi", "Agra Cantt", "New Delhi"],
    aliases: {
      latin: ["tamil nadu express", "tamilnadu express", "tamil nadu exp", "tamilnadu exp", "12621"],
      devanagari: ["तमिलनाडु एक्सप्रेस", "तमिल नाडु एक्सप्रेस", "तामिळनाडू एक्सप्रेस", "१२६२१"],
      telugu: ["తమిళనాడు ఎక్స్‌ప్రెస్"],
      tamil: ["தமிழ்நாடு எக்ஸ்பிரஸ்", "தமிழ்நாடு விரைவு"]
    }
  }
];

// Mock delivery orders for Street/Rider mode (Arjun persona)
export const MOCK_ORDERS = [
  {
    id: "order_001",
    pickup: "Andheri",
    pickupAddress: "Shop 4, Lokhandwala Market, Andheri West",
    distanceKm: 2.1,
    estimatedMinutes: 8,
    items: "2 items",
    paymentOnDelivery: false,
    spokenHindi: "Andheri pickup, do kilometre. Lena hai?",
    spokenEnglish: "Order: Andheri pickup, 2 kilometres. Accept?"
  },
  {
    id: "order_002",
    pickup: "Dadar",
    pickupAddress: "15, Dadar TT Circle, Dadar West",
    distanceKm: 3.4,
    estimatedMinutes: 14,
    items: "1 item",
    paymentOnDelivery: true,
    spokenHindi: "Dadar pickup, saade teen kilometre. Lena hai?",
    spokenEnglish: "Order: Dadar pickup, 3.4 kilometres. Accept?"
  },
  {
    id: "order_003",
    pickup: "Bandra",
    pickupAddress: "Turner Road, Bandra West, near Linking Road",
    distanceKm: 1.7,
    estimatedMinutes: 6,
    items: "3 items",
    paymentOnDelivery: false,
    spokenHindi: "Bandra pickup, paune do kilometre. Lena hai?",
    spokenEnglish: "Order: Bandra pickup, 1.7 kilometres. Accept?"
  }
];

// Convenience lookup by id or number
export function findTrainById(id) {
  return MOCK_TRAINS.find(t => t.id === id) || null;
}

export function findTrainByNumber(num) {
  return MOCK_TRAINS.find(t => t.number === String(num)) || null;
}
