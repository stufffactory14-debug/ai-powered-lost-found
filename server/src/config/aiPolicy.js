function hosted() {
  return process.env.NODE_ENV === "production" || process.env.RENDER === "true";
}

function allowGemini() {
  if (process.env.AI_ENABLED === undefined) return !hosted();
  const key = process.env.GEMINI_API_KEY?.trim();
  return process.env.AI_ENABLED === "true" && Boolean(key) && !/^(?:your-|replace-with-)/i.test(key);
}

// Hosted requests require an explicit confirmation for the submitted content.
// Isolated local fixtures predate that flag. An explicit refusal always wins.
function confirmed(value) {
  return value === true || value === "true" || (value === undefined && !hosted());
}

// Conservative exclusions, not a general-purpose personal data detector.
const contact = /\b(?:e[ -]?mail|contact|call|whats[ -]?app|telegram|instagram|username|address|residence|postcode|zip code|reach me|https?|www)\b/iu;
const identifiers = /\b(?:aadhaa?r|pan card|passport|document|certificate|licen[cs]e|id|identity|student card|bank|credit card|debit card|upi|account|serial|imei|ssn|voter)\b/iu;
const privateDetails = /\b(?:password|passcode|otp|pin|medical|prescription|dob|date of birth|confidential|verification|answer|name|named|belongs to|owner is|my number|phone number|roll number)\b/iu;

function eligibleText(...fields) {
  return fields.every((field) => {
    if (typeof field !== "string" || !field.trim()) return false;
    const value = field.normalize("NFKC");
    return !contact.test(value) && !identifiers.test(value) && !privateDetails.test(value)
      && !/[@#=:/\\\p{Cf}]|\p{L}\.\p{L}|\bat\s+\S+\s+dot\b/iu.test(value)
      && (value.match(/\p{N}/gu)?.length || 0) < 4;
  });
}

function canEmbed(item, kind) {
  if (item.category === "Documents") return false;
  if (kind === "image") return confirmed(item.imageAIConfirmed);
  return confirmed(item.textAIConfirmed) && (!hosted() || eligibleText(item.title, item.description));
}

module.exports = { allowGemini, confirmed, eligibleText, canEmbed };
