import type {
  AgeGroup,
  EducationLevel,
  ExplanationStyle,
  Subject,
  ThinkingMode,
} from '@/types/database';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  description: string;
}

export interface CurriculumSubjectOption {
  id: string;
  code: string;
  name: string;
  board_or_exam: string;
  education_level: EducationLevel;
  grade_range: string | null;
  description: string | null;
  isFromDatabase: boolean;
}

export const EDUCATION_LEVEL_OPTIONS: SelectOption<EducationLevel>[] = [
  {
    value: 'school',
    label: 'School (Grades 6–12)',
    description: 'Middle & secondary school board curriculum',
  },
  {
    value: 'college',
    label: 'College / University',
    description: 'Undergraduate & postgraduate degree coursework',
  },
  {
    value: 'competitive',
    label: 'Competitive Examinations',
    description: 'Dedicated preparation for JEE, NEET, UPSC & entrance exams',
  },
];

export const CLASS_OR_YEAR_BY_LEVEL: Record<EducationLevel, string[]> = {
  school: [
    'Grade 6',
    'Grade 7',
    'Grade 8',
    'Grade 9',
    'Grade 10',
    'Grade 11',
    'Grade 12',
  ],
  college: [
    '1st Year UG',
    '2nd Year UG',
    '3rd Year UG',
    '4th Year UG',
    'Postgraduate',
  ],
  competitive: [
    'Grade 11',
    'Grade 12',
    'Full-time Aspirant',
    '1st Year UG',
    '2nd Year UG',
    '3rd Year UG',
    '4th Year UG',
    'Postgraduate',
  ],
};

export const ALL_CLASS_OR_YEAR_OPTIONS: string[] = [
  'Grade 6',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  'Grade 12',
  '1st Year UG',
  '2nd Year UG',
  '3rd Year UG',
  '4th Year UG',
  'Postgraduate',
  'Full-time Aspirant',
];

export interface BoardOrExamOption {
  value: string;
  label: string;
  subtitle: string;
  recommendedLevels: EducationLevel[];
}

export const BOARD_OR_EXAM_OPTIONS: BoardOrExamOption[] = [
  {
    value: 'CBSE',
    label: 'CBSE',
    subtitle: 'Central Board of Secondary Education (NCERT)',
    recommendedLevels: ['school'],
  },
  {
    value: 'ICSE',
    label: 'ICSE / ISC',
    subtitle: 'CISCE Grades 6–10 & ISC 11–12',
    recommendedLevels: ['school'],
  },
  {
    value: 'State Board',
    label: 'State Board',
    subtitle: 'State Secondary & Higher Secondary Boards',
    recommendedLevels: ['school'],
  },
  {
    value: 'JEE',
    label: 'JEE (Main & Advanced)',
    subtitle: 'Engineering Entrance · Physics, Chemistry, Mathematics',
    recommendedLevels: ['competitive', 'school'],
  },
  {
    value: 'NEET',
    label: 'NEET UG',
    subtitle: 'Medical Entrance · Physics, Chemistry, Biology',
    recommendedLevels: ['competitive', 'school'],
  },
  {
    value: 'UPSC',
    label: 'UPSC CSE',
    subtitle: 'Civil Services · GS Papers I–IV, CSAT, Essay',
    recommendedLevels: ['competitive', 'college'],
  },
  {
    value: 'College/University',
    label: 'College / University',
    subtitle: 'STEM, Commerce, Humanities & Professional Degrees',
    recommendedLevels: ['college'],
  },
];

export const THINKING_LANGUAGE_OPTIONS: SelectOption<string>[] = [
  {
    value: 'English',
    label: 'English',
    description: 'Standard academic English',
  },
  {
    value: 'Hinglish',
    label: 'Hinglish',
    description: 'Conversational Hindi + English technical terms',
  },
  {
    value: 'Manglish',
    label: 'Manglish',
    description: 'Conversational Malayalam + English technical terms',
  },
  {
    value: 'Tanglish',
    label: 'Tanglish',
    description: 'Conversational Tamil + English technical terms',
  },
  {
    value: 'Bengali-English',
    label: 'Bengali-English',
    description: 'Bangla reasoning + English scientific terms',
  },
  {
    value: 'Marathi-English',
    label: 'Marathi-English',
    description: 'Marathi reasoning + English scientific terms',
  },
  {
    value: 'Telugu-English',
    label: 'Telugu-English',
    description: 'Telugu reasoning + English scientific terms',
  },
  {
    value: 'Kannada-English',
    label: 'Kannada-English',
    description: 'Kannada reasoning + English scientific terms',
  },
  {
    value: 'Hindi',
    label: 'Hindi (हिन्दी)',
    description: 'Full Hindi explanations & interaction',
  },
  {
    value: 'Tamil',
    label: 'Tamil (தமிழ்)',
    description: 'Full Tamil explanations & interaction',
  },
  {
    value: 'Malayalam',
    label: 'Malayalam (മലയാളം)',
    description: 'Full Malayalam explanations & interaction',
  },
];

export const THINKING_MODE_OPTIONS: SelectOption<ThinkingMode>[] = [
  {
    value: 'cohesive',
    label: 'Cohesive Mode',
    description:
      'Short, focused guidance when you ask "What is the next step?" or "Why is option C right?"',
  },
  {
    value: 'deep_think_aloud',
    label: 'Deep Think-Aloud Mode',
    description:
      'Explain your full reasoning aloud. StudyFlow listens quietly through normal pauses and flags formula or logic slips.',
  },
  {
    value: 'creative_ideation',
    label: 'Creative Ideation Mode',
    description:
      'Explore concepts via visual analogies, memory hooks, and alternative solution paths.',
  },
  {
    value: 'solo_focus',
    label: 'Solo Focus Mode',
    description:
      'Study independently in silence with voice bookmarks and help only when explicitly requested.',
  },
];

export const EXPLANATION_STYLE_OPTIONS: SelectOption<ExplanationStyle>[] = [
  {
    value: 'step_by_step',
    label: 'Step-by-step explanation',
    description: 'Structured breakdown of each logical step',
  },
  {
    value: 'first_principles',
    label: 'First-principles explanation',
    description: 'Build intuition from core definitions and laws',
  },
  {
    value: 'simple',
    label: 'Simple explanation',
    description: 'Plain-language clarity without heavy jargon',
  },
  {
    value: 'exam_shortcut',
    label: 'Exam-oriented shortcut',
    description: 'Time-saving heuristics, dimensional checks & speed tactics',
  },
  {
    value: 'option_elimination',
    label: 'Explain why other options are incorrect',
    description: 'Pinpoint traps in MCQ distractors',
  },
  {
    value: 'similar_question',
    label: 'Give me a similar practice question',
    description: 'Reinforce concepts immediately with an isomorphic problem',
  },
];

export const DAILY_GOAL_PRESETS = [15, 30, 45, 60, 90, 120] as const;

export const AGE_GROUP_OPTIONS: SelectOption<AgeGroup>[] = [
  {
    value: 'under_13',
    label: 'Under 13 years',
    description: 'Requires parent or legal guardian consent',
  },
  {
    value: '13_to_17',
    label: '13–17 years',
    description: 'Requires parent or legal guardian consent',
  },
  {
    value: '18_plus',
    label: '18 years & above',
    description: 'Adult student account',
  },
];

/**
 * Official curriculum subject taxonomy fallback used ONLY if the database
 * seed migration has not yet populated `public.subjects`.
 */
const OFFICIAL_FALLBACK_TAXONOMY: Omit<
  CurriculumSubjectOption,
  'isFromDatabase'
>[] = [
  // CBSE
  {
    id: 'official:cbse-mathematics',
    code: 'CBSE_MATH',
    name: 'Mathematics',
    board_or_exam: 'CBSE',
    education_level: 'school',
    grade_range: 'Grades 6–12',
    description: 'NCERT Mathematics',
  },
  {
    id: 'official:cbse-science',
    code: 'CBSE_SCI',
    name: 'Science',
    board_or_exam: 'CBSE',
    education_level: 'school',
    grade_range: 'Grades 6–10',
    description: 'NCERT Integrated Physics, Chemistry & Biology',
  },
  {
    id: 'official:cbse-physics',
    code: 'CBSE_PHY',
    name: 'Physics',
    board_or_exam: 'CBSE',
    education_level: 'school',
    grade_range: 'Grades 11–12',
    description: 'Mechanics, Electromagnetism, Optics & Modern Physics',
  },
  {
    id: 'official:cbse-chemistry',
    code: 'CBSE_CHEM',
    name: 'Chemistry',
    board_or_exam: 'CBSE',
    education_level: 'school',
    grade_range: 'Grades 11–12',
    description: 'Physical, Organic & Inorganic Chemistry',
  },
  {
    id: 'official:cbse-biology',
    code: 'CBSE_BIO',
    name: 'Biology',
    board_or_exam: 'CBSE',
    education_level: 'school',
    grade_range: 'Grades 11–12',
    description: 'Cell Biology, Genetics, Physiology & Ecology',
  },
  {
    id: 'official:cbse-cs',
    code: 'CBSE_CS',
    name: 'Computer Science',
    board_or_exam: 'CBSE',
    education_level: 'school',
    grade_range: 'Grades 11–12',
    description: 'Python, SQL & Computer Networks',
  },
  {
    id: 'official:cbse-sst',
    code: 'CBSE_SST',
    name: 'Social Science',
    board_or_exam: 'CBSE',
    education_level: 'school',
    grade_range: 'Grades 6–10',
    description: 'History, Geography, Polity & Economics',
  },
  {
    id: 'official:cbse-econ',
    code: 'CBSE_ECON',
    name: 'Economics',
    board_or_exam: 'CBSE',
    education_level: 'school',
    grade_range: 'Grades 11–12',
    description: 'Microeconomics, Macroeconomics & Indian Economic Development',
  },
  {
    id: 'official:cbse-accountancy',
    code: 'CBSE_ACC',
    name: 'Accountancy',
    board_or_exam: 'CBSE',
    education_level: 'school',
    grade_range: 'Grades 11–12',
    description: 'Financial & Corporate Accounting',
  },
  {
    id: 'official:cbse-english',
    code: 'CBSE_ENG',
    name: 'English',
    board_or_exam: 'CBSE',
    education_level: 'school',
    grade_range: 'Grades 6–12',
    description: 'Reading Comprehension, Grammar & Literature',
  },

  // ICSE / ISC
  {
    id: 'official:icse-math',
    code: 'ICSE_MATH',
    name: 'Mathematics',
    board_or_exam: 'ICSE',
    education_level: 'school',
    grade_range: 'ICSE 6–10 & ISC 11–12',
    description: 'CISCE Pure & Applied Mathematics',
  },
  {
    id: 'official:icse-physics',
    code: 'ICSE_PHY',
    name: 'Physics',
    board_or_exam: 'ICSE',
    education_level: 'school',
    grade_range: 'ICSE 6–10 & ISC 11–12',
    description: 'CISCE Physics Theory & Numericals',
  },
  {
    id: 'official:icse-chemistry',
    code: 'ICSE_CHEM',
    name: 'Chemistry',
    board_or_exam: 'ICSE',
    education_level: 'school',
    grade_range: 'ICSE 6–10 & ISC 11–12',
    description: 'CISCE Analytical, Organic & Physical Chemistry',
  },
  {
    id: 'official:icse-biology',
    code: 'ICSE_BIO',
    name: 'Biology',
    board_or_exam: 'ICSE',
    education_level: 'school',
    grade_range: 'ICSE 6–10 & ISC 11–12',
    description: 'Botany, Zoology & Human Physiology',
  },
  {
    id: 'official:icse-comp-apps',
    code: 'ICSE_COMP',
    name: 'Computer Applications / Science',
    board_or_exam: 'ICSE',
    education_level: 'school',
    grade_range: 'ICSE 9–10 & ISC 11–12',
    description: 'Java, Data Structures & Boolean Logic',
  },
  {
    id: 'official:icse-hist-civics',
    code: 'ICSE_HIST',
    name: 'History, Civics & Geography',
    board_or_exam: 'ICSE',
    education_level: 'school',
    grade_range: 'ICSE 6–10',
    description: 'Indian History, Civics & Topography',
  },
  {
    id: 'official:icse-english',
    code: 'ICSE_ENG',
    name: 'English Language & Literature',
    board_or_exam: 'ICSE',
    education_level: 'school',
    grade_range: 'ICSE 6–10 & ISC 11–12',
    description: 'Composition, Grammar & Prescribed Texts',
  },

  // State Board
  {
    id: 'official:state-math',
    code: 'STATE_MATH',
    name: 'Mathematics',
    board_or_exam: 'State Board',
    education_level: 'school',
    grade_range: 'Grades 6–12',
    description: 'State Curriculum Algebra, Geometry & Calculus',
  },
  {
    id: 'official:state-science',
    code: 'STATE_SCI',
    name: 'General Science',
    board_or_exam: 'State Board',
    education_level: 'school',
    grade_range: 'Grades 6–10',
    description: 'Secondary School Physical & Life Sciences',
  },
  {
    id: 'official:state-physics',
    code: 'STATE_PHY',
    name: 'Physics',
    board_or_exam: 'State Board',
    education_level: 'school',
    grade_range: 'Grades 11–12',
    description: 'Higher Secondary Physics',
  },
  {
    id: 'official:state-chemistry',
    code: 'STATE_CHEM',
    name: 'Chemistry',
    board_or_exam: 'State Board',
    education_level: 'school',
    grade_range: 'Grades 11–12',
    description: 'Higher Secondary Chemistry',
  },
  {
    id: 'official:state-biology',
    code: 'STATE_BIO',
    name: 'Biology',
    board_or_exam: 'State Board',
    education_level: 'school',
    grade_range: 'Grades 11–12',
    description: 'Higher Secondary Botany & Zoology',
  },
  {
    id: 'official:state-social',
    code: 'STATE_SOC',
    name: 'Social Studies / Commerce',
    board_or_exam: 'State Board',
    education_level: 'school',
    grade_range: 'Grades 6–12',
    description: 'History, Geography, Economics & Commerce',
  },

  // JEE
  {
    id: 'official:jee-physics',
    code: 'JEE_PHY',
    name: 'Physics',
    board_or_exam: 'JEE',
    education_level: 'competitive',
    grade_range: 'JEE Main & Advanced',
    description: 'Mechanics, Electrodynamics, Thermodynamics, Optics & Modern Physics',
  },
  {
    id: 'official:jee-chemistry',
    code: 'JEE_CHEM',
    name: 'Chemistry',
    board_or_exam: 'JEE',
    education_level: 'competitive',
    grade_range: 'JEE Main & Advanced',
    description: 'Physical, Organic & Inorganic Chemistry',
  },
  {
    id: 'official:jee-math',
    code: 'JEE_MATH',
    name: 'Mathematics',
    board_or_exam: 'JEE',
    education_level: 'competitive',
    grade_range: 'JEE Main & Advanced',
    description: 'Calculus, Coordinate Geometry, Algebra, Vectors & 3D',
  },

  // NEET
  {
    id: 'official:neet-biology',
    code: 'NEET_BIO',
    name: 'Biology (Botany & Zoology)',
    board_or_exam: 'NEET',
    education_level: 'competitive',
    grade_range: 'NEET UG',
    description: 'NCERT Class 11 & 12 Botany and Zoology',
  },
  {
    id: 'official:neet-physics',
    code: 'NEET_PHY',
    name: 'Physics',
    board_or_exam: 'NEET',
    education_level: 'competitive',
    grade_range: 'NEET UG',
    description: 'Mechanics, Electrostatics, Optics & Modern Physics',
  },
  {
    id: 'official:neet-chemistry',
    code: 'NEET_CHEM',
    name: 'Chemistry',
    board_or_exam: 'NEET',
    education_level: 'competitive',
    grade_range: 'NEET UG',
    description: 'Physical, Organic & Inorganic Chemistry',
  },

  // UPSC
  {
    id: 'official:upsc-gs1',
    code: 'UPSC_GS1',
    name: 'General Studies Paper I',
    board_or_exam: 'UPSC',
    education_level: 'competitive',
    grade_range: 'Prelims & Mains',
    description: 'Indian Heritage, History, World & Indian Geography, Society',
  },
  {
    id: 'official:upsc-gs2',
    code: 'UPSC_GS2',
    name: 'General Studies Paper II',
    board_or_exam: 'UPSC',
    education_level: 'competitive',
    grade_range: 'Prelims & Mains',
    description: 'Polity, Constitution, Governance, Social Justice & IR',
  },
  {
    id: 'official:upsc-gs3',
    code: 'UPSC_GS3',
    name: 'General Studies Paper III',
    board_or_exam: 'UPSC',
    education_level: 'competitive',
    grade_range: 'Prelims & Mains',
    description: 'Economy, Environment, Science & Technology, Internal Security',
  },
  {
    id: 'official:upsc-gs4',
    code: 'UPSC_GS4',
    name: 'General Studies Paper IV (Ethics)',
    board_or_exam: 'UPSC',
    education_level: 'competitive',
    grade_range: 'Mains',
    description: 'Ethics, Integrity, Aptitude & Case Studies',
  },
  {
    id: 'official:upsc-csat',
    code: 'UPSC_CSAT',
    name: 'CSAT (Aptitude & Reasoning)',
    board_or_exam: 'UPSC',
    education_level: 'competitive',
    grade_range: 'Prelims Paper II',
    description: 'Comprehension, Logical Reasoning & Numeracy',
  },
  {
    id: 'official:upsc-essay',
    code: 'UPSC_ESSAY',
    name: 'Essay Paper',
    board_or_exam: 'UPSC',
    education_level: 'competitive',
    grade_range: 'Mains',
    description: 'Structured Philosophical & Socio-Economic Essays',
  },

  // College / University
  {
    id: 'official:college-cs',
    code: 'COL_CS',
    name: 'Computer Science & Data Structures',
    board_or_exam: 'College/University',
    education_level: 'college',
    grade_range: 'UG / PG',
    description: 'Algorithms, Operating Systems, DBMS & Software Engineering',
  },
  {
    id: 'official:college-eng-math',
    code: 'COL_MATH',
    name: 'Engineering & Higher Mathematics',
    board_or_exam: 'College/University',
    education_level: 'college',
    grade_range: 'UG / PG',
    description: 'Linear Algebra, Multivariable Calculus, Differential Equations & Probability',
  },
  {
    id: 'official:college-physics',
    code: 'COL_PHY',
    name: 'University Physics & Electronics',
    board_or_exam: 'College/University',
    education_level: 'college',
    grade_range: 'UG / PG',
    description: 'Classical Mechanics, Quantum Physics, Electromagnetics & Circuits',
  },
  {
    id: 'official:college-chem-bio',
    code: 'COL_LIFE',
    name: 'Chemistry & Life Sciences',
    board_or_exam: 'College/University',
    education_level: 'college',
    grade_range: 'UG / PG',
    description: 'Biochemistry, Molecular Biology & Organic Synthesis',
  },
  {
    id: 'official:college-econ-fin',
    code: 'COL_ECON',
    name: 'Economics, Finance & Statistics',
    board_or_exam: 'College/University',
    education_level: 'college',
    grade_range: 'UG / PG',
    description: 'Econometrics, Micro/Macro Theory & Corporate Finance',
  },
  {
    id: 'official:college-humanities',
    code: 'COL_HUM',
    name: 'Humanities & Social Sciences',
    board_or_exam: 'College/University',
    education_level: 'college',
    grade_range: 'UG / PG',
    description: 'Psychology, Political Theory, History & Sociology',
  },
];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

function matchesBoardFilter(
  subjectBoard: string,
  selectedBoard: string
): boolean {
  const normalizedSubject = subjectBoard.trim().toLowerCase();
  const normalizedSelected = selectedBoard.trim().toLowerCase();

  if (normalizedSubject === normalizedSelected) {
    return true;
  }

  const aliasGroups: Record<string, string[]> = {
    cbse: ['cbse'],
    icse: ['icse', 'isc', 'icse/isc', 'cisce'],
    'state board': ['state board', 'state boards', 'state'],
    jee: ['jee', 'jee main', 'jee advanced', 'jee (main & advanced)'],
    neet: ['neet', 'neet ug'],
    upsc: ['upsc', 'upsc cse'],
    'college/university': [
      'college/university',
      'college',
      'university',
      'ug',
      'pg',
    ],
  };

  const aliases = aliasGroups[normalizedSelected] ?? [normalizedSelected];
  return aliases.some(
    (alias) =>
      normalizedSubject === alias || normalizedSubject.includes(alias)
  );
}

/**
 * Resolves official curriculum subjects for the selected board/exam.
 * Uses real rows from `public.subjects` when present, falling back cleanly
 * to the official curriculum taxonomy only when the DB seed hasn't run yet.
 */
export function getSubjectsForBoard(
  dbSubjects: Subject[],
  selectedBoard: string
): CurriculumSubjectOption[] {
  const matchingDbSubjects = dbSubjects.filter(
    (subject) =>
      subject.is_official &&
      matchesBoardFilter(subject.board_or_exam, selectedBoard)
  );

  if (matchingDbSubjects.length > 0) {
    return matchingDbSubjects.map((subject) => ({
      id: subject.id,
      code: subject.code,
      name: subject.name,
      board_or_exam: subject.board_or_exam,
      education_level: subject.education_level,
      grade_range: subject.grade_range,
      description: subject.description,
      isFromDatabase: true,
    }));
  }

  return OFFICIAL_FALLBACK_TAXONOMY.filter((subject) =>
    matchesBoardFilter(subject.board_or_exam, selectedBoard)
  ).map((subject) => ({
    ...subject,
    isFromDatabase: false,
  }));
}
