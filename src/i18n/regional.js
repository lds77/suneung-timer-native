// 나라마다 다른 것 — 시험 이름처럼 번역으로 풀 수 없는 것 (2026-12-24)
// 한국어에서는 쓰지 않는다(수능·중간고사 등은 원래 코드 그대로). 날짜는 넣지 않는다 — 해마다 바뀌고 틀리면 해롭다.
// school: 앱의 학교급(elementary_* · middle · high · nsuneung · university · exam_prep)
import { I, currentLanguage } from './runtime';
import { phoneRegion } from './boot';

const S = (middle, high, univ, prep) => ({ middle, high, univ, prep });
export const EXAMS = {
  en: S(['Midterms', 'Finals', 'Placement test'], ['Finals', 'Midterms', 'Mock exam', 'Entrance exam'], ['Midterms', 'Finals', 'Graduation'], ['Exam day', 'Mock exam', 'Interview']),
  ja: S(['中間テスト', '期末テスト', '高校入試', '英検'], ['共通テスト', '中間テスト', '期末テスト', '模試'], ['中間試験', '期末試験', 'TOEIC', '卒業'], ['本試験', '模試', '面接']),
  'zh-Hant': S(['段考', '期末考', '會考', '模擬考'], ['學測', '分科測驗', '段考', '模擬考'], ['期中考', '期末考', '多益', '畢業'], ['國考', '證照考試', '面試']),
  th: S(['กลางภาค', 'ปลายภาค', 'สอบเข้า ม.4'], ['TGAT/TPAT', 'A-Level', 'กลางภาค', 'ปลายภาค'], ['มิดเทอม', 'ไฟนอล', 'เรียนจบ'], ['สอบ ก.พ.', 'วันสอบจริง', 'สัมภาษณ์']),
  vi: S(['Giữa kỳ', 'Cuối kỳ', 'Thi vào lớp 10'], ['Thi tốt nghiệp', 'ĐGNL', 'Giữa kỳ', 'Cuối kỳ'], ['Giữa kỳ', 'Cuối kỳ', 'IELTS', 'Tốt nghiệp'], ['Thi công chức', 'Thi chứng chỉ', 'Phỏng vấn']),
  id: S(['UTS', 'UAS', 'Try out'], ['UTBK-SNBT', 'UTS', 'UAS', 'Try out'], ['UTS', 'UAS', 'Sidang skripsi', 'Wisuda'], ['Tes CPNS', 'Try out', 'Wawancara']),
  tr: S(['LGS', '1. yazılı', '2. yazılı', 'Deneme'], ['YKS', '1. yazılı', '2. yazılı', 'Deneme'], ['Vize', 'Final', 'Bütünleme', 'Mezuniyet'], ['KPSS', 'Deneme', 'Mülakat']),
  es: S(['Parcial', 'Final', 'Examen'], ['Examen de admisión', 'Parcial', 'Final', 'Simulacro'], ['Parcial', 'Final', 'Tesis', 'Graduación'], ['Examen', 'Simulacro', 'Entrevista']),
  pt: S(['Teste', 'Prova final', 'Apresentação'], ['Exame nacional', 'Teste', 'Prova-modelo'], ['Frequência', 'Exame', 'Recurso', 'Defesa'], ['Concurso', 'Prova-modelo', 'Entrevista']),
  'pt-BR': S(['Prova', 'Prova final', 'Simulado'], ['ENEM', 'Vestibular', 'Prova', 'Simulado'], ['Prova', 'Final', 'TCC', 'Formatura'], ['Concurso', 'Simulado', 'Entrevista']),
  de: S(['Klassenarbeit', 'Test', 'MSA'], ['Abitur', 'Klausur', 'Referat'], ['Klausur', 'Hausarbeit', 'Bachelorarbeit'], ['Prüfung', 'Probeprüfung', 'Bewerbung']),
  fr: S(['Contrôle', 'Brevet', 'Brevet blanc'], ['Bac', 'Bac blanc', 'Contrôle', 'Grand oral'], ['Partiels', 'Rattrapages', 'Soutenance'], ['Concours', 'Concours blanc', 'Oral']),
  it: S(['Verifica', 'Interrogazione', 'Esame'], ['Maturità', 'Verifica', 'Interrogazione'], ['Esame', 'Appello', 'Laurea'], ['Concorso', 'Simulazione', 'Orale']),
  ru: S(['Экзамен', 'Контрольная', 'Пробник'], ['Выпускной экзамен', 'Пробник', 'Контрольная'], ['Зачёт', 'Экзамен', 'Сессия', 'Диплом'], ['Экзамен', 'Пробник', 'Собеседование']),
  pl: S(['Egzamin 8-klasisty', 'Sprawdzian', 'Kartkówka'], ['Matura', 'Próbna matura', 'Sprawdzian'], ['Kolokwium', 'Egzamin', 'Sesja', 'Obrona'], ['Egzamin', 'Próbny egzamin', 'Rozmowa']),
  nl: S(['Proefwerk', 'Toetsweek', 'SO'], ['Eindexamen', 'Schoolexamen', 'Toetsweek'], ['Tentamen', 'Hertentamen', 'Scriptie'], ['Examen', 'Proefexamen', 'Gesprek']),
  // 중국 본토에는 내지 않는다 — 유학생에게 맞춘다(말레이시아·싱가포르는 아래 지역 표)
  'zh-Hans': S(['期中考试', '期末考试', '模拟考'], ['升学考试', '期中考试', '期末考试', '模拟考'], ['期中考试', '期末考试', '雅思', '毕业'], ['考证', '模拟考', '面试']),
  ms: S(['UASA', 'Ujian', 'Kuiz'], ['SPM', 'STPM', 'Percubaan', 'Ujian'], ['Ujian', 'Peperiksaan akhir', 'Tesis'], ['Peperiksaan', 'Percubaan', 'Temu duga']),
  hi: S(['हाफ़-ईयरली', 'फ़ाइनल परीक्षा', 'ओलंपियाड'], ['बोर्ड परीक्षा', 'JEE', 'NEET', 'CUET'], ['सेमेस्टर परीक्षा', 'इंटरनल', 'GATE'], ['UPSC', 'SSC', 'मॉक टेस्ट', 'इंटरव्यू']),
  ar: S(['اختبار نصفي', 'اختبار نهائي'], ['الثانوية العامة', 'اختبار نصفي', 'اختبار نهائي'], ['اختبار نصفي', 'اختبار نهائي', 'التخرج'], ['يوم الاختبار', 'اختبار تجريبي', 'مقابلة']),
};

// 같은 말을 써도 시험 이름은 나라마다 다르다 — 폰의 지역에 맞는 것이 있으면 위의 것 대신 쓴다 (2026-12-26).
// 영어로 쓰는 인도 학생에게는 Boards · JEE가, 나이지리아 학생에게는 WAEC · JAMB가 자기 시험이다.
// 싱가포르는 2027년부터 O-Level이 SEC로, 필리핀은 2026년 6월부터 분기 시험이 학기 시험(term exam)으로 바뀌었다. 말레이시아의 UASA는 그대로다
export const EXAMS_BY_REGION = {
  'en-IN': S(['Half-yearly', 'Final exam', 'Olympiad'], ['Board exam', 'JEE', 'NEET', 'CUET'], ['Semester exam', 'Internals', 'GATE'], ['UPSC', 'SSC', 'Mock test', 'Interview']),
  'en-GB': S(['GCSE', 'Mock', 'End-of-year exam'], ['A-level', 'GCSE', 'Mock', 'Coursework'], ['Exams', 'Dissertation', 'Graduation'], ['Exam day', 'Mock exam', 'Interview']),
  'en-NG': S(['BECE', 'Term exam', 'Mock exam'], ['WAEC', 'JAMB', 'NECO', 'Mock exam'], ['Semester exam', 'Project defence', 'Convocation'], ['Exam day', 'Mock exam', 'Interview']),
  'en-GH': S(['BECE', 'Term exam', 'Mock exam'], ['WASSCE', 'Mock exam', 'Term exam'], ['Mid-sem', 'End of sem', 'Project defence'], ['Exam day', 'Mock exam', 'Interview']),
  'en-KE': S(['End-term exam', 'CAT', 'Mock exam'], ['KCSE', 'Mock exam', 'End-term exam', 'CAT'], ['CAT', 'Semester exam', 'Project defence'], ['Exam day', 'Mock exam', 'Interview']),
  'en-ZA': S(['June exams', 'November exams', 'Test'], ['Matric finals', 'Prelims', 'June exams'], ['Semester test', 'Exams', 'Graduation'], ['Board exam', 'Mock exam', 'Interview']),
  'en-PK': S(['Mid-term', 'Final exam', 'Class test'], ['Matric', 'Inter exam', 'MDCAT', 'ECAT'], ['Mids', 'Finals', 'Thesis'], ['CSS', 'Mock test', 'Interview']),
  'en-BD': S(['Half-yearly', 'Annual exam', 'Model test'], ['SSC', 'HSC', 'Admission test', 'Model test'], ['Mid-term', 'Semester final', 'Thesis'], ['BCS', 'Model test', 'Viva']),
  'en-PH': S(['Term exam', 'Summative test', 'Quiz'], ['Entrance exam', 'UPCAT', 'Term exam', 'Mock exam'], ['Midterms', 'Finals', 'Thesis defense', 'Graduation'], ['Board exam', 'Civil service exam', 'Mock exam', 'Interview']),
  'en-MY': S(['UASA', 'Test', 'Quiz'], ['SPM', 'STPM', 'MUET', 'Trial exam'], ['Mid-semester test', 'Final exam', 'Thesis'], ['Exam day', 'Mock exam', 'Interview']),
  'en-SG': S(['WA', 'End-of-year exam', 'Mock exam'], ['SEC', 'A-Level', 'Prelims', 'WA'], ['Midterms', 'Finals', 'FYP'], ['Exam day', 'Mock exam', 'Interview']),
  'en-HK': S(['Term test', 'Final exam', 'Mock exam'], ['HKDSE', 'Mock exam', 'Final exam'], ['Midterms', 'Finals', 'FYP', 'Graduation'], ['Exam day', 'Mock exam', 'Interview']),
  'en-AU': S(['Semester exam', 'Assessment', 'Test'], ['HSC', 'VCE', 'Trial exam', 'Assessment'], ['Mid-semester exam', 'Final exam', 'Thesis', 'Graduation'], ['Exam day', 'Mock exam', 'Interview']),
  'en-NZ': S(['End-of-year exam', 'Assessment', 'Test'], ['NCEA', 'Mock exam', 'Assessment'], ['Mid-semester test', 'Final exam', 'Thesis', 'Graduation'], ['Exam day', 'Mock exam', 'Interview']),
  'zh-Hant-HK': S(['測驗', '考試', '模擬試'], ['DSE', '模擬試', '考試'], ['期中試', '期末試', 'FYP', '畢業'], ['考牌', '模擬試', '面試']),
  'zh-Hans-MY': S(['UASA', '年终考试', '模拟考'], ['SPM', '统考', 'STPM', '预考'], ['期中考试', '期末考试', '论文', '毕业'], ['考证', '模拟考', '面试']),
  'zh-Hans-SG': S(['WA', '年终考试', '模拟考'], ['SEC', 'A-Level', '预考', 'WA'], ['期中考试', '期末考试', 'FYP', '毕业'], ['考证', '模拟考', '面试']),
  'es-ES': S(['Parcial', 'Final', 'Examen'], ['Selectividad', 'Parcial', 'Final', 'Simulacro'], ['Parcial', 'Final', 'TFG', 'Graduación'], ['Oposición', 'Simulacro', 'Entrevista']),
  'es-MX': S(['Parcial', 'Final', 'Examen'], ['Examen de admisión', 'EXANI-II', 'Parcial', 'Final'], ['Parcial', 'Final', 'Tesis', 'Graduación'], ['Examen', 'Simulacro', 'Entrevista']),
  'es-CO': S(['Bimestral', 'Final', 'Examen'], ['ICFES', 'Simulacro', 'Bimestral', 'Final'], ['Parcial', 'Final', 'Tesis', 'Grado'], ['Concurso', 'Simulacro', 'Entrevista']),
  'es-CL': S(['Prueba', 'Control', 'Examen'], ['PAES', 'Ensayo PAES', 'Prueba'], ['Certamen', 'Examen', 'Tesis', 'Titulación'], ['Examen', 'Simulacro', 'Entrevista']),
  'es-AR': S(['Prueba', 'Integradora', 'Examen'], ['Ingreso', 'Prueba', 'Integradora'], ['Parcial', 'Final', 'Recuperatorio', 'Tesis'], ['Examen', 'Simulacro', 'Entrevista']),
  'de-AT': S(['Schularbeit', 'Test', 'Prüfung'], ['Matura', 'Schularbeit', 'Test'], ['Prüfung', 'Klausur', 'Bachelorarbeit'], ['Prüfung', 'Probeprüfung', 'Bewerbung']),
  'de-CH': S(['Prüfung', 'Test', 'Gymiprüfung'], ['Matura', 'Prüfung', 'Maturaarbeit'], ['Prüfung', 'Seminararbeit', 'Bachelorarbeit'], ['Prüfung', 'Probeprüfung', 'Bewerbung']),
  'fr-CA': S(['Examen', 'Test', 'Examen final'], ['Examen du ministère', 'Examen final', 'Examen'], ['Mi-session', 'Final', 'Mémoire'], ['Examen', 'Simulation', 'Entrevue']),
  'ru-RU': S(['ОГЭ', 'Контрольная', 'Пробник'], ['ЕГЭ', 'Пробник', 'Контрольная'], ['Зачёт', 'Экзамен', 'Сессия', 'Диплом'], ['Экзамен', 'Пробник', 'Собеседование']),
  'ru-KZ': S(['Экзамен', 'СОЧ', 'СОР'], ['ЕНТ', 'Пробник', 'СОЧ'], ['Зачёт', 'Экзамен', 'Сессия', 'Диплом'], ['Экзамен', 'Пробник', 'Собеседование']),
  'ru-KG': S(['Экзамен', 'Контрольная', 'Пробник'], ['ОРТ', 'Пробник', 'Контрольная'], ['Зачёт', 'Экзамен', 'Сессия', 'Диплом'], ['Экзамен', 'Пробник', 'Собеседование']),
};

// 해외 첫 판은 중학생부터 고른다 — 스토어에 「13세 이상」으로 내면서 초등학생을 고르게 하면 말이 어긋난다.
// 이미 초등으로 쓰던 사람의 설정은 그대로 둔다. 어린이 규정을 갖추면 이 줄만 바꾸면 된다
export const schoolAllowed = school => I.ko || !String(school || '').startsWith('elementary');

// D-Day를 만들 때 고르는 이름. 날짜는 사용자가 고른다
export const examPresets = (school, region = phoneRegion()) => {
  const lang = currentLanguage();
  const e = EXAMS_BY_REGION[`${lang}-${region}`] || EXAMS[lang] || EXAMS.en;
  const list = school === 'university' ? e.univ
    : school === 'exam_prep' ? e.prep
      : school === 'middle' || String(school || '').startsWith('elementary') ? e.middle : e.high;
  return list.map(label => ({ label, date: null }));
};
