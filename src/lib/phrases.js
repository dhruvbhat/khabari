// src/lib/phrases.js
// Every locally generated spoken line in Hindi (romanized), English, Telugu and Marathi.
// PA announcement replies are not here: they come from /api/extract.

const T = {
  whereTo: { hi: () => 'Kahan jaana hai?', en: () => 'Where are you going?', te: () => 'మీరు ఎక్కడికి వెళ్తున్నారు?', mr: () => 'कुठे जायचं आहे?' },
  routine: { hi: (n) => `Roz wali ${n}?`, en: (n) => `Your usual ${n}?`, te: (n) => `రోజూ వెళ్ళే ${n}నా?`, mr: (n) => `नेहमीची ${n}?` },
  confirm: { hi: (n) => `${n}. Sahi hai?`, en: (n) => `${n}. Is that right?`, te: (n) => `${n}. సరేనా?`, mr: (n) => `${n}. बरोबर आहे का?` },
  whichTrain: { hi: () => 'Theek hai, kaun si train?', en: () => 'Okay, which train?', te: () => 'సరే, ఏ రైలు?', mr: () => 'ठीक आहे, कोणती ट्रेन?' },
  whichRepeat: { hi: () => 'Kaun si train? Phir se boliye.', en: () => 'Which train? Please repeat.', te: () => 'ఏ రైలు? మళ్ళీ చెప్పండి.', mr: () => 'कोणती ट्रेन? पुन्हा सांगा.' },
  fastOrSlow: { hi: () => 'Fast ya slow?', en: () => 'Fast or slow?', te: () => 'ఫాస్ట్ లేదా స్లో?', mr: () => 'फास्ट की स्लो?' },
  watching: { hi: () => 'Theek hai, announcement aate hi bataunga.', en: () => 'Okay, I will tell you when it is announced.', te: () => 'సరే, ప్రకటన వచ్చిన వెంటనే చెప్తాను.', mr: () => 'ठीक आहे, घोषणा होताच सांगतो.' },
  unclear: { hi: () => 'Shor zyada hai, phir se boliye.', en: () => 'Too noisy, please say again.', te: () => 'శబ్దం ఎక్కువగా ఉంది, మళ్ళీ చెప్పండి.', mr: () => 'खूप आवाज आहे, पुन्हा सांगा.' },
  choose: { hi: (a, b) => `${a} ya ${b}? Pehli ya doosri?`, en: (a, b) => `${a} or ${b}? First or second?`, te: (a, b) => `${a} లేదా ${b}? మొదటిదా, రెండోదా?`, mr: (a, b) => `${a} की ${b}? पहिली की दुसरी?` },
  noAnnouncement: { hi: () => 'Koi announcement abhi tak nahi hua.', en: () => 'No announcement yet.', te: () => 'ఇంకా ప్రకటన లేదు.', mr: () => 'अजून कोणतीही घोषणा झालेली नाही.' },
  platformIs: { hi: (n, p) => `${n} platform ${p} par hai.`, en: (n, p) => `${n} is on platform ${p}.`, te: (n, p) => `${n} ప్లాట్‌ఫామ్ ${p} పై ఉంది.`, mr: (n, p) => `${n} प्लॅटफॉर्म ${p} वर आहे.` },
  lateBy: { hi: (n, d) => `${n} ${d} minute late hai.`, en: (n, d) => `${n} is ${d} minutes late.`, te: (n, d) => `${n} ${d} నిమిషాలు ఆలస్యంగా ఉంది.`, mr: (n, d) => `${n} ${d} मिनिटे उशिरा आहे.` },
  onTime: { hi: (n) => `${n} time par hai.`, en: (n) => `${n} is on time.`, te: (n) => `${n} సమయానికి ఉంది.`, mr: (n) => `${n} वेळेवर आहे.` },
  streetOn: { hi: () => 'Street mode shuru. Peeche se EV ki awaaz pe alert karunga.', en: () => 'Street mode on. I will warn you about EVs behind you.', te: () => 'స్ట్రీట్ మోడ్ ప్రారంభమైంది. వెనుక నుండి EV వస్తే హెచ్చరిస్తాను.', mr: () => 'स्ट्रीट मोड सुरू. मागून EV आली तर सांगतो.' },
  boardedQ: { hi: () => 'Chadh gaye?', en: () => 'Did you board the train?', te: () => 'ఎక్కారా?', mr: () => 'गाडीत चढलात का?' },
  journeyStarted: { hi: () => 'Theek hai, station track kar raha hoon.', en: () => 'Okay, tracking your stops.', te: () => 'సరే, స్టేషన్లు ట్రాక్ చేస్తున్నాను.', mr: () => 'ठीक आहे, स्टेशनवर लक्ष ठेवतो.' },
  nextStop: { hi: (s) => `Agla station ${s}.`, en: (s) => `Next stop ${s}.`, te: (s) => `తదుపరి స్టేషన్ ${s}.`, mr: (s) => `पुढील स्टेशन ${s}.` },
  stopsLeft: { hi: (n, d) => `${n === 2 ? 'Do' : 'Ek'} station baad ${d}.`, en: (n, d) => `${d} in ${n} stops.`, te: (n, d) => `ఇంకా ${n} స్టేషన్ల తర్వాత ${d}.`, mr: (n, d) => `${n === 2 ? 'दोन' : 'एक'} स्टेशननंतर ${d}.` },
  platformSwitch: {
    hi: (d, p, o) => `${d} platform ${p} par rukegi${o ? `, ${o} par nahi` : ''}.`,
    en: (d, p, o) => `At ${d}, platform ${p}${o ? `, not ${o}` : ''}.`,
    te: (d, p, o) => `${d} లో ప్లాట్‌ఫామ్ ${p} పై ఆగుతుంది${o ? `, ${o} పై కాదు` : ''}.`,
    mr: (d, p, o) => `${d} ला प्लॅटफॉर्म ${p} वर थांबेल${o ? `, ${o} वर नाही` : ''}.`,
  },
  offRoute: {
    hi: (d) => `Lagta hai yeh train ${d} nahi jaati, agle station par utar jaiye.`,
    en: (d) => `This train may not go to ${d}. Get down at the next station.`,
    te: (d) => `ఈ రైలు ${d} వెళ్ళదు అనిపిస్తోంది, తదుపరి స్టేషన్‌లో దిగండి.`,
    mr: (d) => `ही गाडी ${d} ला जात नाही असं दिसतं, पुढच्या स्टेशनवर उतरा.`,
  },
  ev: { hi: () => 'Peeche se EV bike aa rahi hai.', en: () => 'EV bike coming from behind.', te: () => 'వెనుక నుండి EV బైక్ వస్తోంది.', mr: () => 'मागून EV बाईक येत आहे.' },
  order: { hi: (p, km) => `${p} pickup, ${km} kilometre. Lena hai?`, en: (p, km) => `${p} pickup, ${km} kilometres. Accept?`, te: (p, km) => `${p} పికప్, ${km} కిలోమీటర్లు. తీసుకుంటారా?`, mr: (p, km) => `${p} पिकअप, ${km} किलोमीटर. घ्यायचा का?` },
  orderYes: { hi: (p) => `Order accept kiya. ${p} jaiye.`, en: (p) => `Order accepted. Go to ${p}.`, te: (p) => `ఆర్డర్ అంగీకరించబడింది. ${p} వెళ్ళండి.`, mr: (p) => `ऑर्डर घेतली. ${p} ला जा.` },
  orderNo: { hi: () => 'Order decline kiya.', en: () => 'Order declined.', te: () => 'ఆర్డర్ తిరస్కరించబడింది.', mr: () => 'ऑर्डर नाकारली.' },
  arrived: {
    hi: (n, d) => `${n} ka destination ${d} aa gaya. Band ho raha hoon.`,
    en: (n, d) => `${n} has reached ${d}. Shutting down.`,
    te: (n, d) => `${n} గమ్యస్థానం ${d} వచ్చింది. ఆపేస్తున్నాను.`,
    mr: (n, d) => `${n} चे ${d} आले. मी बंद होतो.`,
  },
  bye: { hi: () => 'Theek hai, band ho raha hoon.', en: () => 'Okay, shutting down.', te: () => 'సరే, ఆపేస్తున్నాను.', mr: () => 'ठीक आहे, मी बंद होतो.' },
  listPrefix: { hi: () => 'List ke hisaab se:', en: () => 'According to the list:', te: () => 'లిస్ట్ ప్రకారం:', mr: () => 'यादीनुसार:' },
  listItem: { hi: (n, p) => `${n} platform ${p}`, en: (n, p) => `${n} platform ${p}`, te: (n, p) => `${n} ప్లాట్‌ఫామ్ ${p}`, mr: (n, p) => `${n} प्लॅटफॉर्म ${p}` },
  listLate: { hi: (d) => `, ${d} minute late`, en: (d) => `, ${d} minutes late`, te: (d) => `, ${d} నిమిషాలు ఆలస్యం`, mr: (d) => `, ${d} मिनिटे उशिरा` },
  micDead: { hi: () => 'Mic nahi chal raha. Mic ki permission dijiye, phir screen dabaiye.', en: () => 'Microphone is not working. Allow the mic, then tap the screen.', te: () => 'మైక్ పనిచేయడం లేదు. మైక్ అనుమతి ఇచ్చి, స్క్రీన్ నొక్కండి.', mr: () => 'माइक चालत नाही. माइकला परवानगी द्या आणि स्क्रीन दाबा.' },
  offline: { hi: () => 'Network nahi hai. Board dekhiye ya kisi se poochhiye.', en: () => 'No network. Check the board or ask someone.', te: () => 'నెట్‌వర్క్ లేదు. బోర్డు చూడండి లేదా ఎవరినైనా అడగండి.', mr: () => 'नेटवर्क नाही. बोर्ड पहा किंवा कोणाला तरी विचारा.' },
  silence: { hi: () => 'Kuch sunai nahi diya. Screen dabakar phir se boliye.', en: () => 'I heard nothing. Tap the screen and speak again.', te: () => 'ఏమీ వినబడలేదు. స్క్రీన్ నొక్కి మళ్ళీ చెప్పండి.', mr: () => 'काही ऐकू आले नाही. स्क्रीन दाबून पुन्हा बोला.' },
};

const LANGS = { hi: 'hi', hin: 'hi', hinglish: 'hi', en: 'en', eng: 'en', te: 'te', tel: 'te', mr: 'mr', mar: 'mr' };

export const normLang = (value) => LANGS[String(value || '').toLowerCase().split('-')[0]] || 'hi';

export const say = (language, key, ...args) => T[key][normLang(language)](...args);

// Marathi and Telugu voices read their own script; Hindi/English use the Latin name.
export function trainName(train, language) {
  const script = { mr: 'devanagari', te: 'telugu' }[normLang(language)];
  return (script && train.aliases[script]?.[0]) || train.name;
}
