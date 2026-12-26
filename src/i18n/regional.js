// 나라마다 다른 것 — 시험 이름처럼 번역으로 풀 수 없는 것 (2026-12-24)
// 한국어에서는 쓰지 않는다(수능·중간고사 등은 원래 코드 그대로). 날짜는 넣지 않는다 — 해마다 바뀌고 틀리면 해롭다.
// school: 앱의 학교급(elementary_* · middle · high · nsuneung · university · exam_prep)
import { I, currentLanguage } from './runtime';

const S = (middle, high, univ, prep) => ({ middle, high, univ, prep });
export const EXAMS = {
  en: S(['Midterms', 'Finals', 'Placement test'], ['Finals', 'Midterms', 'Mock exam', 'Entrance exam'], ['Midterms', 'Finals', 'Graduation'], ['Exam day', 'Mock exam', 'Interview']),
  ja: S(['中間テスト', '期末テスト', '高校入試', '英検'], ['共通テスト', '中間テスト', '期末テスト', '模試'], ['中間試験', '期末試験', 'TOEIC', '卒業'], ['本試験', '模試', '面接']),
  'zh-Hant': S(['段考', '期末考', '會考', '模擬考'], ['學測', '分科測驗', '段考', '模擬考'], ['期中考', '期末考', '多益', '畢業'], ['國考', '證照考試', '面試']),
  th: S(['กลางภาค', 'ปลายภาค', 'สอบเข้า ม.4'], ['TGAT/TPAT', 'A-Level', 'กลางภาค', 'ปลายภาค'], ['มิดเทอม', 'ไฟนอล', 'เรียนจบ'], ['สอบ ก.พ.', 'วันสอบจริง', 'สัมภาษณ์']),
  vi: S(['Giữa kỳ', 'Cuối kỳ', 'Thi vào lớp 10'], ['Thi tốt nghiệp', 'ĐGNL', 'Giữa kỳ', 'Cuối kỳ'], ['Giữa kỳ', 'Cuối kỳ', 'IELTS', 'Tốt nghiệp'], ['Thi công chức', 'Thi chứng chỉ', 'Phỏng vấn']),
  id: S(['UTS', 'UAS', 'Try out'], ['UTBK-SNBT', 'UTS', 'UAS', 'Try out'], ['UTS', 'UAS', 'Sidang skripsi', 'Wisuda'], ['Tes CPNS', 'Try out', 'Wawancara']),
  tr: S(['LGS', '1. yazılı', '2. yazılı', 'Deneme'], ['YKS', '1. yazılı', '2. yazılı', 'Deneme'], ['Vize', 'Final', 'Bütünleme', 'Mezuniyet'], ['KPSS', 'Deneme', 'Mülakat']),
  es: S(['Parcial', 'Final', 'Examen'], ['Selectividad', 'Parcial', 'Final', 'Simulacro'], ['Parcial', 'Final', 'TFG', 'Graduación'], ['Oposición', 'Simulacro', 'Entrevista']),
  pt: S(['Teste', 'Prova final', 'Apresentação'], ['Exame nacional', 'Teste', 'Prova-modelo'], ['Frequência', 'Exame', 'Recurso', 'Defesa'], ['Concurso', 'Prova-modelo', 'Entrevista']),
  'pt-BR': S(['Prova', 'Prova final', 'Simulado'], ['ENEM', 'Vestibular', 'Prova', 'Simulado'], ['Prova', 'Final', 'TCC', 'Formatura'], ['Concurso', 'Simulado', 'Entrevista']),
  de: S(['Klassenarbeit', 'Test', 'MSA'], ['Abitur', 'Klausur', 'Referat'], ['Klausur', 'Hausarbeit', 'Bachelorarbeit'], ['Prüfung', 'Probeprüfung', 'Bewerbung']),
  fr: S(['Contrôle', 'Brevet', 'Brevet blanc'], ['Bac', 'Bac blanc', 'Contrôle', 'Grand oral'], ['Partiels', 'Rattrapages', 'Soutenance'], ['Concours', 'Concours blanc', 'Oral']),
  it: S(['Verifica', 'Interrogazione', 'Esame'], ['Maturità', 'Verifica', 'Interrogazione'], ['Esame', 'Appello', 'Laurea'], ['Concorso', 'Simulazione', 'Orale']),
  ru: S(['ОГЭ', 'Контрольная', 'Пробник'], ['ЕГЭ', 'Пробник', 'Контрольная'], ['Зачёт', 'Экзамен', 'Сессия', 'Диплом'], ['Экзамен', 'Пробник', 'Собеседование']),
  pl: S(['Egzamin 8-klas.', 'Sprawdzian', 'Kartkówka'], ['Matura', 'Próbna matura', 'Sprawdzian'], ['Kolokwium', 'Egzamin', 'Sesja', 'Obrona'], ['Egzamin', 'Próbny egzamin', 'Rozmowa']),
  nl: S(['Proefwerk', 'Toetsweek', 'SO'], ['Eindexamen', 'Schoolexamen', 'Toetsweek'], ['Tentamen', 'Hertentamen', 'Scriptie'], ['Examen', 'Proefexamen', 'Gesprek']),
  // 중국 본토에는 내지 않는다 — 싱가포르·말레이시아·유학생에게 맞춘다
  'zh-Hans': S(['期中考试', '期末考试', 'O-Level'], ['A-Level', 'SPM', '期中考试', '模拟考'], ['期中考试', '期末考试', '雅思', '毕业'], ['考证', '模拟考', '面试']),
  ms: S(['UASA', 'Ujian', 'Kuiz'], ['SPM', 'STPM', 'Percubaan', 'Ujian'], ['Ujian', 'Peperiksaan akhir', 'Tesis'], ['Peperiksaan', 'Percubaan', 'Temu duga']),
  hi: S(['हाफ़-ईयरली', 'फ़ाइनल परीक्षा', 'ओलंपियाड'], ['बोर्ड परीक्षा', 'JEE', 'NEET', 'CUET'], ['सेमेस्टर परीक्षा', 'इंटरनल', 'GATE'], ['UPSC', 'SSC', 'मॉक टेस्ट', 'इंटरव्यू']),
  ar: S(['اختبار نصفي', 'اختبار نهائي'], ['الثانوية العامة', 'اختبار نصفي', 'اختبار نهائي'], ['اختبار نصفي', 'اختبار نهائي', 'التخرج'], ['يوم الاختبار', 'اختبار تجريبي', 'مقابلة']),
};

// 해외 첫 판은 중학생부터 고른다 — 스토어에 「13세 이상」으로 내면서 초등학생을 고르게 하면 말이 어긋난다.
// 이미 초등으로 쓰던 사람의 설정은 그대로 둔다. 어린이 규정을 갖추면 이 줄만 바꾸면 된다
export const schoolAllowed = school => I.ko || !String(school || '').startsWith('elementary');

// D-Day를 만들 때 고르는 이름. 날짜는 사용자가 고른다
export const examPresets = (school) => {
  const e = EXAMS[currentLanguage()] || EXAMS.en;
  const list = school === 'university' ? e.univ
    : school === 'exam_prep' ? e.prep
      : school === 'middle' || String(school || '').startsWith('elementary') ? e.middle : e.high;
  return list.map(label => ({ label, date: null }));
};
