// api/_lib/reply.js — repeat suppression, urgency and templated ~12-word replies.
// Templates (not LLM text) so a reply can never contain facts that were not extracted.

const DELAY_JUMP_MIN = 5;

const T = {
  hi: {
    attention: 'ध्यान दीजिए।',
    platform: (n, p, extra) => `${n} प्लेटफ़ॉर्म ${p} पर${extra}।`,
    moved: (n, p) => `${n} अब प्लेटफ़ॉर्म ${p} पर।`,
    cancelled: (n) => `${n} रद्द हो गई है।`,
    delayed: (n, d) => `${n} अब ${d} मिनट लेट है।`,
    unclear: (n) => `${n} का अनाउंसमेंट हुआ, प्लेटफ़ॉर्म साफ़ नहीं सुना।`,
    inMin: (m) => `, ${m} मिनट में`,
    late: (d) => `, ${d} मिनट लेट`,
  },
  hinglish: {
    attention: 'Dhyan dijiye.',
    platform: (n, p, extra) => `${n} platform ${p} par${extra}.`,
    moved: (n, p) => `${n} ab platform ${p} par.`,
    cancelled: (n) => `${n} cancel ho gayi hai.`,
    delayed: (n, d) => `${n} ab ${d} minute late hai.`,
    unclear: (n) => `${n} ka announcement hua, platform saaf nahi suna.`,
    inMin: (m) => `, ${m} minute mein`,
    late: (d) => `, ${d} minute late`,
  },
  mr: {
    attention: 'कृपया लक्ष द्या.',
    platform: (n, p, extra) => `${n} प्लॅटफॉर्म ${p} वर${extra}.`,
    moved: (n, p) => `${n} आता प्लॅटफॉर्म ${p} वर.`,
    cancelled: (n) => `${n} रद्द झाली आहे.`,
    delayed: (n, d) => `${n} आता ${d} मिनिटे उशिरा आहे.`,
    unclear: (n) => `${n} ची घोषणा झाली, प्लॅटफॉर्म नीट ऐकू आला नाही.`,
    inMin: (m) => `, ${m} मिनिटांत`,
    late: (d) => `, ${d} मिनिटे उशिरा`,
  },
  te: {
    attention: 'గమనించండి.',
    platform: (n, p, extra) => `${n} ప్లాట్‌ఫామ్ ${p} పై${extra}.`,
    moved: (n, p) => `${n} ఇప్పుడు ప్లాట్‌ఫామ్ ${p} పైకి వస్తుంది.`,
    cancelled: (n) => `${n} రద్దు చేయబడింది.`,
    delayed: (n, d) => `${n} ఇప్పుడు ${d} నిమిషాలు ఆలస్యం.`,
    unclear: (n) => `${n} ప్రకటన వచ్చింది, ప్లాట్‌ఫామ్ స్పష్టంగా వినబడలేదు.`,
    inMin: (m) => `, ${m} నిమిషాల్లో`,
    late: (d) => `, ${d} నిమిషాలు ఆలస్యం`,
  },
  en: {
    attention: 'Attention.',
    platform: (n, p, extra) => `${n} on platform ${p}${extra}.`,
    moved: (n, p) => `${n} now on platform ${p}.`,
    cancelled: (n) => `${n} has been cancelled.`,
    delayed: (n, d) => `${n} is now ${d} minutes late.`,
    unclear: (n) => `${n} was announced, platform not clearly heard.`,
    inMin: (m) => `, in ${m} minutes`,
    late: (d) => `, ${d} minutes late`,
  },
};

const SCRIPT_KEY = { hi: 'devanagari', mr: 'devanagari', te: 'telugu' };

export function spokenName(train, lang) {
  return train.aliases?.[SCRIPT_KEY[lang]]?.[0] || train.name;
}

function urgencyReason(last, facts) {
  if (!last) return facts.status === 'cancelled' ? 'cancelled' : null;
  if (facts.status === 'cancelled') return last.status === 'cancelled' ? null : 'cancelled';
  if (last.platform != null && facts.platform != null && Number(last.platform) !== facts.platform) return 'moved';
  if (facts.delayMinutes != null && facts.delayMinutes - (last.delayMinutes || 0) >= DELAY_JUMP_MIN) return 'delayed';
  return null;
}

// Nothing new: a fact the clip did not mention never counts as a change; countdowns are ignored.
function isRepeat(last, facts) {
  if (!last) return false;
  if (facts.status === 'cancelled') return last.status === 'cancelled';
  const newPlatform = facts.platform != null && Number(last.platform) !== facts.platform;
  const worseDelay = (facts.delayMinutes || 0) > (last.delayMinutes || 0);
  return !newPlatform && !worseDelay && last.status !== 'cancelled';
}

export function buildReply({ facts, lastState, name, language }) {
  const t = T[language] || T.hi;
  const reason = urgencyReason(lastState, facts);

  if (reason) {
    const body = reason === 'cancelled' ? t.cancelled(name)
      : reason === 'moved' ? t.moved(name, facts.platform)
      : t.delayed(name, facts.delayMinutes);
    return { spokenReply: `${t.attention} ${body}`, urgent: true };
  }

  if (isRepeat(lastState, facts)) return { spokenReply: null, urgent: false };
  if (facts.platform == null) {
    return { spokenReply: facts.delayMinutes > 0 ? t.delayed(name, facts.delayMinutes) : t.unclear(name), urgent: false };
  }

  const minutes = facts.time?.match(/^(\d+)\s*min/i)?.[1];
  let extra = minutes ? t.inMin(minutes) : facts.time ? `, ${facts.time}` : '';
  if (facts.delayMinutes > 0) extra += t.late(facts.delayMinutes);
  return { spokenReply: t.platform(name, facts.platform, extra), urgent: false };
}
