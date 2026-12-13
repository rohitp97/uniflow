// Conductor screen labels (en, hi, kn) and passenger readbacks (en, hi, kn, ta, te).

export const LANGUAGE_NAMES = { en: 'English', hi: 'हिन्दी', kn: 'ಕನ್ನಡ', ta: 'தமிழ்', te: 'తెలుగు' };

const UI = {
  en: { modify: 'Modify passengers', sayPassengers: 'Say the passengers', each: 'each', passengers: 'Passengers', speak: 'Speak', next: 'Next stop', from: 'Boarding at', keypad: 'Keypad', log: 'Trip log', listening: 'Listening…', hold: 'Hold the machine towards the passenger', heard: 'Heard', correct: 'Correct', change: 'Change', total: 'Total', check: 'Check eligibility', choose: 'Which stop?', pay: 'Ask passenger to scan the bus QR code', upi: 'Paid by UPI', cash: 'Paid by cash', notVerified: 'Payment not auto-verified. Check the passenger’s screen.', retry: 'Try again', cancel: 'Cancel', done: 'Done', offline: 'Voice offline, use keypad', near: 'near', changed: 'Passenger corrected themselves', issue: 'Print ticket', pick: 'Pick the stop', lastStop: 'Last stop reached', ticket: 'Ticket', settings: 'Settings', suggest: 'Nearest stop ahead', away: 'm away', printed: 'Ticket printed', submit: 'Read this', man: 'Man', adult: 'Adult', woman: 'Woman · free', half: 'Half (child)', senior: 'Senior', tapWoman: 'Tap to confirm', confirmWomen: 'Look, then tap ✓ to confirm each free ticket for women.', changeStop: 'Change stop' },
  hi: { modify: 'यात्री बदलें', sayPassengers: 'यात्री बोलिए', each: 'प्रति', passengers: 'यात्री', speak: 'बोलिए', next: 'अगला स्टॉप', from: 'चढ़ने का स्टॉप', keypad: 'कीपैड', log: 'ट्रिप लॉग', listening: 'सुन रहा है…', hold: 'मशीन यात्री की ओर रखें', heard: 'सुना', correct: 'सही है', change: 'बदलें', total: 'कुल', check: 'पात्रता जाँचें', choose: 'कौन सा स्टॉप?', pay: 'यात्री से बस का QR कोड स्कैन करवाएँ', upi: 'UPI से मिला', cash: 'नकद मिला', notVerified: 'भुगतान अपने-आप जाँचा नहीं गया। यात्री की स्क्रीन देखें।', retry: 'फिर से', cancel: 'रद्द करें', done: 'हो गया', offline: 'आवाज़ बंद है, कीपैड इस्तेमाल करें', near: 'के पास', changed: 'यात्री ने अपनी बात सुधारी', issue: 'टिकट छापें', pick: 'स्टॉप चुनें', lastStop: 'आख़िरी स्टॉप आ गया', ticket: 'टिकट', settings: 'सेटिंग', suggest: 'आगे का सबसे पास स्टॉप', away: 'मी दूर', printed: 'टिकट छप गया', submit: 'यह पढ़ें', man: 'पुरुष', adult: 'वयस्क', woman: 'महिला · मुफ़्त', half: 'आधा (बच्चा)', senior: 'वरिष्ठ', tapWoman: 'पुष्टि करें', confirmWomen: 'देखकर ✓ दबाएँ, फिर महिला का मुफ़्त टिकट बनेगा।', changeStop: 'स्टॉप बदलें' },
  kn: { modify: 'ಪ್ರಯಾಣಿಕರನ್ನು ಬದಲಿಸಿ', sayPassengers: 'ಪ್ರಯಾಣಿಕರನ್ನು ಹೇಳಿ', each: 'ಪ್ರತಿ', passengers: 'ಪ್ರಯಾಣಿಕರು', speak: 'ಮಾತನಾಡಿ', next: 'ಮುಂದಿನ ನಿಲ್ದಾಣ', from: 'ಹತ್ತಿದ ನಿಲ್ದಾಣ', keypad: 'ಕೀಪ್ಯಾಡ್', log: 'ಟ್ರಿಪ್ ಲಾಗ್', listening: 'ಕೇಳುತ್ತಿದೆ…', hold: 'ಯಂತ್ರವನ್ನು ಪ್ರಯಾಣಿಕರ ಕಡೆ ಹಿಡಿಯಿರಿ', heard: 'ಕೇಳಿದ್ದು', correct: 'ಸರಿ', change: 'ಬದಲಿಸಿ', total: 'ಒಟ್ಟು', check: 'ಅರ್ಹತೆ ಪರಿಶೀಲಿಸಿ', choose: 'ಯಾವ ನಿಲ್ದಾಣ?', pay: 'ಬಸ್‌ನ QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಲು ಹೇಳಿ', upi: 'UPI ಪಾವತಿ', cash: 'ನಗದು ಪಾವತಿ', notVerified: 'ಪಾವತಿ ತಾನಾಗಿ ಪರಿಶೀಲನೆಯಾಗಿಲ್ಲ. ಪ್ರಯಾಣಿಕರ ಸ್ಕ್ರೀನ್ ನೋಡಿ.', retry: 'ಮತ್ತೆ', cancel: 'ರದ್ದು', done: 'ಆಯಿತು', offline: 'ಧ್ವನಿ ಇಲ್ಲ, ಕೀಪ್ಯಾಡ್ ಬಳಸಿ', near: 'ಹತ್ತಿರ', changed: 'ಪ್ರಯಾಣಿಕರು ತಿದ್ದಿಕೊಂಡರು', issue: 'ಟಿಕೆಟ್ ಮುದ್ರಿಸಿ', pick: 'ನಿಲ್ದಾಣ ಆರಿಸಿ', lastStop: 'ಕೊನೆಯ ನಿಲ್ದಾಣ ಬಂದಿದೆ', ticket: 'ಟಿಕೆಟ್', settings: 'ಸೆಟ್ಟಿಂಗ್ಸ್', suggest: 'ಮುಂದಿನ ಹತ್ತಿರದ ನಿಲ್ದಾಣ', away: 'ಮೀ ದೂರ', printed: 'ಟಿಕೆಟ್ ಮುದ್ರಣವಾಯಿತು', submit: 'ಇದನ್ನು ಓದಿ', man: 'ಪುರುಷ', adult: 'ವಯಸ್ಕರು', woman: 'ಮಹಿಳೆ · ಉಚಿತ', half: 'ಅರ್ಧ (ಮಗು)', senior: 'ಹಿರಿಯರು', tapWoman: 'ದೃಢೀಕರಿಸಿ', confirmWomen: 'ನೋಡಿ, ನಂತರ ✓ ಒತ್ತಿ ಮಹಿಳೆಯ ಉಚಿತ ಟಿಕೆಟ್ ದೃಢೀಕರಿಸಿ.', changeStop: 'ನಿಲ್ದಾಣ ಬದಲಿಸಿ' },
};

// Passes, fare questions and the fallback banner.
const MORE = {
  en: { stepPay: 'Payment', payHow: 'How is the passenger paying?', upiHint: 'Scan the bus QR', cashWord: 'Cash', cashHint: 'Work out the change', upiReceived: 'UPI payment received', back: 'Back', cashGiven: 'Cash given', exact: 'Exact', returnChange: 'Change to return', cashReceived: 'Cash received', paymentConfirmed: 'Payment confirmed', paidWith: 'Paid with', giveChange: 'Give back change:', printing: 'Printing ticket…', tearOff: 'Tear the ticket off and hand it over.', nextPassenger: 'Next passenger', reprint: 'Reprint (duplicate)', sayYes: 'Say “yes” or “no”', sayPaid: 'Say “UPI” or “cash”', notAnswer: 'Not a yes or no. Tap, or say it again.', sayHowPaid: 'Say “UPI” or “cash”, or tap.', fareTitle: 'Fare', perTicket: 'per ticket', issueTicket: 'Issue ticket', validTill: 'Valid till', pickPass: 'Which pass?', passHolder: 'Pass holder', checkPassNote: 'Check the pass: photo, name and date. No ticket is needed if it is valid.', passValid: 'Pass is valid', passInvalid: 'Not valid, sell a ticket', passChecked: 'Pass checked', bigGroup: 'Large group: count the passengers before issuing.', passes: 'passes', fallback: 'Sarvam unavailable, using browser speech', micBlocked: 'Microphone is blocked. Type or dictate here.' },
  hi: { stepPay: 'भुगतान', payHow: 'यात्री कैसे भुगतान कर रहे हैं?', upiHint: 'बस का QR स्कैन करें', cashWord: 'नकद', cashHint: 'छुट्टा गिनें', upiReceived: 'UPI भुगतान मिला', back: 'पीछे', cashGiven: 'दिए गए पैसे', exact: 'पूरे', returnChange: 'लौटाने हैं', cashReceived: 'नकद मिला', paymentConfirmed: 'भुगतान पक्का', paidWith: 'भुगतान', giveChange: 'छुट्टा लौटाएँ:', printing: 'टिकट छप रहा है…', tearOff: 'टिकट फाड़कर यात्री को दें।', nextPassenger: 'अगला यात्री', reprint: 'फिर छापें (प्रति)', sayYes: '“हाँ” या “नहीं” बोलिए', sayPaid: '“UPI” या “कैश” बोलिए', notAnswer: 'हाँ या ना समझ नहीं आया। टैप करें या फिर बोलें।', sayHowPaid: '“UPI” या “कैश” बोलिए, या टैप करें।', fareTitle: 'किराया', perTicket: 'प्रति टिकट', issueTicket: 'टिकट दें', validTill: 'मान्य', pickPass: 'कौन सा पास?', passHolder: 'पास वाले यात्री', checkPassNote: 'पास जाँचें: फ़ोटो, नाम और तारीख़। सही हो तो टिकट नहीं चाहिए।', passValid: 'पास सही है', passInvalid: 'सही नहीं, टिकट दें', passChecked: 'पास जाँचा गया', bigGroup: 'बड़ा समूह: टिकट से पहले यात्री गिनें।', passes: 'पास', fallback: 'Sarvam उपलब्ध नहीं, ब्राउज़र स्पीच चालू', micBlocked: 'माइक बंद है। यहाँ लिखें या बोलकर लिखवाएँ।' },
  kn: { stepPay: 'ಪಾವತಿ', payHow: 'ಪ್ರಯಾಣಿಕರು ಹೇಗೆ ಪಾವತಿಸುತ್ತಾರೆ?', upiHint: 'ಬಸ್‌ನ QR ಸ್ಕ್ಯಾನ್ ಮಾಡಿ', cashWord: 'ನಗದು', cashHint: 'ಚಿಲ್ಲರೆ ಲೆಕ್ಕ', upiReceived: 'UPI ಪಾವತಿ ಬಂತು', back: 'ಹಿಂದೆ', cashGiven: 'ಕೊಟ್ಟ ಹಣ', exact: 'ಸರಿಯಾಗಿ', returnChange: 'ಹಿಂತಿರುಗಿಸಬೇಕು', cashReceived: 'ನಗದು ಬಂತು', paymentConfirmed: 'ಪಾವತಿ ದೃಢವಾಯಿತು', paidWith: 'ಪಾವತಿ', giveChange: 'ಚಿಲ್ಲರೆ ಕೊಡಿ:', printing: 'ಟಿಕೆಟ್ ಮುದ್ರಣವಾಗುತ್ತಿದೆ…', tearOff: 'ಟಿಕೆಟ್ ಹರಿದು ಪ್ರಯಾಣಿಕರಿಗೆ ಕೊಡಿ.', nextPassenger: 'ಮುಂದಿನ ಪ್ರಯಾಣಿಕರು', reprint: 'ಮತ್ತೆ ಮುದ್ರಿಸಿ (ಪ್ರತಿ)', sayYes: '“ಹೌದು” ಅಥವಾ “ಇಲ್ಲ” ಹೇಳಿ', sayPaid: '“UPI” ಅಥವಾ “ಕ್ಯಾಶ್” ಹೇಳಿ', notAnswer: 'ಹೌದು ಅಥವಾ ಇಲ್ಲ ಅರ್ಥವಾಗಲಿಲ್ಲ. ಒತ್ತಿ ಅಥವಾ ಮತ್ತೆ ಹೇಳಿ.', sayHowPaid: '“UPI” ಅಥವಾ “ಕ್ಯಾಶ್” ಹೇಳಿ, ಅಥವಾ ಒತ್ತಿ.', fareTitle: 'ದರ', perTicket: 'ಪ್ರತಿ ಟಿಕೆಟ್', issueTicket: 'ಟಿಕೆಟ್ ನೀಡಿ', validTill: 'ಮಾನ್ಯ', pickPass: 'ಯಾವ ಪಾಸ್?', passHolder: 'ಪಾಸ್ ಹೊಂದಿರುವವರು', checkPassNote: 'ಪಾಸ್ ಪರಿಶೀಲಿಸಿ: ಫೋಟೋ, ಹೆಸರು, ದಿನಾಂಕ. ಸರಿಯಿದ್ದರೆ ಟಿಕೆಟ್ ಬೇಡ.', passValid: 'ಪಾಸ್ ಸರಿಯಿದೆ', passInvalid: 'ಸರಿಯಿಲ್ಲ, ಟಿಕೆಟ್ ನೀಡಿ', passChecked: 'ಪಾಸ್ ಪರಿಶೀಲಿಸಲಾಗಿದೆ', bigGroup: 'ದೊಡ್ಡ ಗುಂಪು: ಟಿಕೆಟ್ ಮೊದಲು ಪ್ರಯಾಣಿಕರನ್ನು ಎಣಿಸಿ.', passes: 'ಪಾಸ್', fallback: 'Sarvam ಲಭ್ಯವಿಲ್ಲ, ಬ್ರೌಸರ್ ಧ್ವನಿ ಬಳಸಲಾಗುತ್ತಿದೆ', micBlocked: 'ಮೈಕ್ ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ. ಇಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ ಅಥವಾ ಹೇಳಿ ಬರೆಸಿ.' },
};

const PASS_NAMES = {
  en: { daily: 'Daily pass', weekly: 'Weekly pass', monthly: 'Monthly pass' },
  hi: { daily: 'दैनिक पास', weekly: 'साप्ताहिक पास', monthly: 'मासिक पास' },
  kn: { daily: 'ದಿನದ ಪಾಸ್', weekly: 'ವಾರದ ಪಾಸ್', monthly: 'ತಿಂಗಳ ಪಾಸ್' },
  ta: { daily: 'தினசரி பாஸ்', weekly: 'வாராந்திர பாஸ்', monthly: 'மாதாந்திர பாஸ்' },
  te: { daily: 'రోజువారీ పాస్', weekly: 'వారపు పాస్', monthly: 'నెలవారీ పాస్' },
};

const TYPES = {
  en: { adult: 'adult', child: 'child', senior: 'senior', ladies_free: 'ladies free' },
  hi: { adult: 'वयस्क', child: 'बच्चा', senior: 'वरिष्ठ', ladies_free: 'महिला मुफ़्त' },
  kn: { adult: 'ವಯಸ್ಕರು', child: 'ಮಗು', senior: 'ಹಿರಿಯರು', ladies_free: 'ಮಹಿಳೆ ಉಚಿತ' },
  ta: { adult: 'பெரியவர்', child: 'குழந்தை', senior: 'மூத்தவர்', ladies_free: 'பெண் இலவசம்' },
  te: { adult: 'పెద్దవారు', child: 'చిన్నారి', senior: 'వృద్ధులు', ladies_free: 'మహిళ ఉచితం' },
};

const SAY = {
  en: { rupees: 'rupees', free: 'free', retry: 'Couldn’t catch the stop, please say it again.', silence: 'Didn’t hear anything.', passed: (p, n) => `This bus has already passed ${p}.${n ? ` Please get down at the next stop, ${n}.` : ''}`, off_route: (p) => `This bus does not go to ${p}.` },
  hi: { rupees: 'रुपये', free: 'मुफ़्त', retry: 'स्टॉप समझ नहीं आया, कृपया फिर से बोलिए।', silence: 'कुछ सुनाई नहीं दिया।', passed: (p, n) => `यह बस ${p} से आगे निकल चुकी है।${n ? ` कृपया अगले स्टॉप, ${n}, पर उतर जाइए।` : ''}`, off_route: (p) => `यह बस ${p} नहीं जाती।` },
  kn: { rupees: 'ರೂಪಾಯಿ', free: 'ಉಚಿತ', retry: 'ನಿಲ್ದಾಣ ಅರ್ಥವಾಗಲಿಲ್ಲ, ದಯವಿಟ್ಟು ಮತ್ತೆ ಹೇಳಿ.', silence: 'ಏನೂ ಕೇಳಿಸಲಿಲ್ಲ.', passed: (p, n) => `ಈ ಬಸ್ ${p} ದಾಟಿ ಬಂದಿದೆ.${n ? ` ದಯವಿಟ್ಟು ಮುಂದಿನ ನಿಲ್ದಾಣ, ${n}, ನಲ್ಲಿ ಇಳಿಯಿರಿ.` : ''}`, off_route: (p) => `ಈ ಬಸ್ ${p} ಕಡೆ ಹೋಗುವುದಿಲ್ಲ.` },
  ta: { rupees: 'ரூபாய்', free: 'இலவசம்', retry: 'நிறுத்தம் புரியவில்லை, மீண்டும் சொல்லுங்கள்.', silence: 'எதுவும் கேட்கவில்லை.', passed: (p, n) => `இந்த பேருந்து ${p} தாண்டிவிட்டது.${n ? ` தயவுசெய்து அடுத்த நிறுத்தம், ${n}, இல் இறங்குங்கள்.` : ''}`, off_route: (p) => `இந்த பேருந்து ${p} செல்லாது.` },
  te: { rupees: 'రూపాయలు', free: 'ఉచితం', retry: 'స్టాప్ అర్థం కాలేదు, దయచేసి మళ్ళీ చెప్పండి.', silence: 'ఏమీ వినిపించలేదు.', passed: (p, n) => `ఈ బస్సు ${p} దాటిపోయింది.${n ? ` దయచేసి తర్వాతి స్టాప్, ${n}, వద్ద దిగండి.` : ''}`, off_route: (p) => `ఈ బస్సు ${p} వెళ్ళదు.` },
};

// Said to the passenger, in their language.
const ASK = {
  en: { fare: (s, n) => `${s}: ${n} rupees per ticket.`, showPass: 'Please show your pass.' },
  hi: { fare: (s, n) => `${s}: एक टिकट ${n} रुपये।`, showPass: 'कृपया अपना पास दिखाइए।' },
  kn: { fare: (s, n) => `${s}: ಒಂದು ಟಿಕೆಟ್‌ಗೆ ${n} ರೂಪಾಯಿ.`, showPass: 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಪಾಸ್ ತೋರಿಸಿ.' },
  ta: { fare: (s, n) => `${s}: ஒரு டிக்கெட் ${n} ரூபாய்.`, showPass: 'தயவுசெய்து உங்கள் பாஸைக் காட்டுங்கள்.' },
  te: { fare: (s, n) => `${s}: ఒక్క టికెట్ ${n} రూపాయలు.`, showPass: 'దయచేసి మీ పాస్ చూపించండి.' },
};

// A landmark is not a stop: say and show which stop on this route is nearest to it.
const NEAREST = {
  en: { say: (p) => `Nearest stop to ${p}:`, show: (p, s, m) => `${p} is not a stop on this route. Nearest stop: ${s}${m ? `, ${m} m away` : ''}.` },
  hi: { say: (p) => `${p} के सबसे पास का स्टॉप:`, show: (p, s, m) => `${p} इस रूट का स्टॉप नहीं है। सबसे पास का स्टॉप: ${s}${m ? `, ${m} मी दूर` : ''}।` },
  kn: { say: (p) => `${p} ಗೆ ಹತ್ತಿರದ ನಿಲ್ದಾಣ:`, show: (p, s, m) => `${p} ಈ ಮಾರ್ಗದ ನಿಲ್ದಾಣವಲ್ಲ. ಹತ್ತಿರದ ನಿಲ್ದಾಣ: ${s}${m ? `, ${m} ಮೀ ದೂರ` : ''}.` },
  ta: { say: (p) => `${p} க்கு அருகிலுள்ள நிறுத்தம்:`, show: (p, s, m) => `${p} இந்த வழித்தடத்தில் நிறுத்தம் இல்லை. அருகிலுள்ள நிறுத்தம்: ${s}${m ? `, ${m} மீ` : ''}.` },
  te: { say: (p) => `${p} కి దగ్గరి స్టాప్:`, show: (p, s, m) => `${p} ఈ మార్గంలో స్టాప్ కాదు. దగ్గరి స్టాప్: ${s}${m ? `, ${m} మీ దూరం` : ''}.` },
};
export const nearest = (lang) => NEAREST[lang] || NEAREST.en;

export const label = (lang, key) => UI[lang]?.[key] ?? MORE[lang]?.[key] ?? UI.en[key] ?? MORE.en[key];
export const passName = (lang, type) => (PASS_NAMES[lang] || PASS_NAMES.en)[type];
export const ask = (lang) => ASK[lang] || ASK.en;
export const typeName = (lang, type) => (TYPES[lang] || TYPES.en)[type];
export const say = (lang) => SAY[lang] || SAY.en;
export const stopName = (stop, lang) => stop.name[lang] || stop.name.en;

export function readback(lang, stop, passengers, total, via = null) {
  const people = passengers.map((p) => `${p.count} ${typeName(lang, p.type)}`).join(', ');
  return `${via ? `${nearest(lang).say(via)} ` : ''}${stopName(stop, lang)}, ${people}, ${total ? `${total} ${say(lang).rupees}` : say(lang).free}.`;
}
