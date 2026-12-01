/** A small fixed dictionary for the seal page (no model): preview labels and page text in English, Kannada and Hindi. */
export type Lang = "en" | "kn" | "hi";
export const LANGS: { id: Lang; label: string }[] = [
  { id: "en", label: "English" },
  { id: "kn", label: "ಕನ್ನಡ" },
  { id: "hi", label: "हिन्दी" },
];

/** English label (as in the tool's input schema) → [Kannada, Hindi]. */
const LABELS: Record<string, [string, string]> = {
  "applicant name": ["ಅರ್ಜಿದಾರರ ಹೆಸರು", "आवेदक का नाम"],
  "date of birth": ["ಜನ್ಮ ದಿನಾಂಕ", "जन्म तिथि"],
  gender: ["ಲಿಂಗ", "लिंग"],
  "mobile number": ["ಮೊಬೈಲ್ ಸಂಖ್ಯೆ", "मोबाइल नंबर"],
  email: ["ಇಮೇಲ್", "ईमेल"],
  course: ["ಕೋರ್ಸ್", "पाठ्यक्रम"],
  "year of study": ["ಅಧ್ಯಯನದ ವರ್ಷ", "अध्ययन का वर्ष"],
  "institution name": ["ಸಂಸ್ಥೆಯ ಹೆಸರು", "संस्थान का नाम"],
  "annual family income (rs)": ["ಕುಟುಂಬದ ವಾರ್ಷಿಕ ಆದಾಯ (ರೂ)", "वार्षिक पारिवारिक आय (रु)"],
  "annual family income": ["ಕುಟುಂಬದ ವಾರ್ಷಿಕ ಆದಾಯ", "वार्षिक पारिवारिक आय"],
  category: ["ವರ್ಗ", "श्रेणी"],
  "declaration that the information is true": ["ಮಾಹಿತಿ ಸತ್ಯವೆಂಬ ಘೋಷಣೆ", "जानकारी सही होने की घोषणा"],
  "income certificate file": ["ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ ಕಡತ", "आय प्रमाणपत्र फ़ाइल"],
  "existing pass number": ["ಈಗಿನ ಪಾಸ್ ಸಂಖ್ಯೆ", "मौजूदा पास नंबर"],
  "confirmation that the personal details shown are correct": ["ತೋರಿಸಿದ ವೈಯಕ್ತಿಕ ವಿವರಗಳು ಸರಿಯಾಗಿವೆ ಎಂಬ ದೃಢೀಕರಣ", "दिखाए गए व्यक्तिगत विवरण सही होने की पुष्टि"],
  "photo file": ["ಭಾವಚಿತ್ರ ಕಡತ", "फ़ोटो फ़ाइल"],
  route: ["ಮಾರ್ಗ", "मार्ग"],
  "valid from": ["ಮಾನ್ಯತೆ ಆರಂಭ", "से मान्य"],
  "valid to": ["ಮಾನ್ಯತೆ ಅಂತ್ಯ", "तक मान्य"],
  "student id": ["ವಿದ್ಯಾರ್ಥಿ ಗುರುತಿನ ಸಂಖ್ಯೆ", "छात्र आईडी"],
  "name on card": ["ಕಾರ್ಡ್‌ನಲ್ಲಿರುವ ಹೆಸರು", "कार्ड पर नाम"],
};

/** Page text. */
const TEXT = {
  title: ["Approve this submission", "ಈ ಸಲ್ಲಿಕೆಯನ್ನು ಅನುಮೋದಿಸಿ", "इस आवेदन को मंज़ूरी दें"],
  intro: [
    "Only you can send this. Check every detail, then approve with your fingerprint or face.",
    "ಇದನ್ನು ನೀವು ಮಾತ್ರ ಕಳುಹಿಸಬಹುದು. ಪ್ರತಿಯೊಂದು ವಿವರವನ್ನು ಪರಿಶೀಲಿಸಿ, ನಂತರ ಬೆರಳಚ್ಚು ಅಥವಾ ಮುಖದಿಂದ ಅನುಮೋದಿಸಿ.",
    "इसे सिर्फ़ आप भेज सकते हैं। हर विवरण जाँचें, फिर फ़िंगरप्रिंट या चेहरे से मंज़ूरी दें।",
  ],
  sealCode: ["Seal code", "ಮುದ್ರೆ ಸಂಕೇತ", "सील कोड"],
  sealCodeHint: [
    "It must match the code your assistant told you.",
    "ಇದು ನಿಮ್ಮ ಸಹಾಯಕ ಹೇಳಿದ ಸಂಕೇತಕ್ಕೆ ಹೊಂದಿಕೆಯಾಗಬೇಕು.",
    "यह आपके सहायक द्वारा बताए गए कोड से मेल खाना चाहिए।",
  ],
  approve: ["Approve with fingerprint or face", "ಬೆರಳಚ್ಚು ಅಥವಾ ಮುಖದಿಂದ ಅನುಮೋದಿಸಿ", "फ़िंगरप्रिंट या चेहरे से मंज़ूरी दें"],
  cancel: ["Cancel this submission", "ಈ ಸಲ್ಲಿಕೆಯನ್ನು ರದ್ದುಮಾಡಿ", "यह आवेदन रद्द करें"],
  sealed: ["Sealed by you", "ನೀವು ಮುದ್ರೆ ಹಾಕಿದ್ದೀರಿ", "आपने सील कर दिया"],
  done: ["Submitted", "ಸಲ್ಲಿಸಲಾಗಿದೆ", "जमा हो गया"],
  cancelled: ["Cancelled. Nothing was sent.", "ರದ್ದಾಗಿದೆ. ಏನನ್ನೂ ಕಳುಹಿಸಲಾಗಿಲ್ಲ.", "रद्द हो गया। कुछ भी नहीं भेजा गया।"],
} as const;

const IDX: Record<Lang, number> = { en: 0, kn: 1, hi: 2 };

export function t(key: keyof typeof TEXT, lang: Lang): string {
  return TEXT[key][IDX[lang]] ?? TEXT[key][0];
}

/** The label in the chosen language (unknown labels stay in English). */
export function label(english: string, lang: Lang): string {
  if (lang === "en") return english;
  return LABELS[english.trim().toLowerCase()]?.[IDX[lang] - 1] ?? english;
}
