/**
 * The fixed lists learner essays are read against. Keys are stored in skill_analyses, so a key
 * is never renamed or reused: changing what one means needs the essays analysed again.
 * The web app has the labels for the same keys (messages `skills`).
 */
type Entry = { key: string; question: string };

const TASK_1: Entry[] = [
  { key: 'key_features', question: 'Are the key features of the chart or diagram covered?' },
  { key: 'clear_overview', question: 'Is there a clear overview of the main trends or stages?' },
  { key: 'accurate_data', question: 'Are the figures and details reported correctly?' },
  { key: 'useful_comparisons', question: 'Are relevant comparisons made?' },
  { key: 'right_focus', question: 'Does it keep to what is shown, without opinions or minor detail?' },
];

const TASK_2: Entry[] = [
  { key: 'answers_question', question: 'Does the essay answer every part of the question?' },
  { key: 'clear_position', question: 'Is the opinion clear from start to end?' },
  { key: 'developed_ideas', question: 'Is each main idea explained in full?' },
  { key: 'convincing_support', question: 'Do reasons and examples persuade the reader?' },
  { key: 'on_topic', question: 'Does every paragraph serve the question?' },
];

/** The other three criteria ask the same of both tasks. */
const COMMON: Entry[] = [
  { key: 'logical_order', question: 'Do ideas come in an order that makes sense?' },
  { key: 'smooth_flow', question: 'Does each sentence lead into the next?' },
  { key: 'linking_words', question: 'Are linking words natural, not forced?' },
  { key: 'one_idea', question: 'Does each paragraph keep to one point?' },
  { key: 'clear_references', question: 'Is it clear what "this", "it" and "they" refer to?' },
  { key: 'word_range', question: 'Is there enough variety, without repeating?' },
  { key: 'precise_words', question: 'Does each word mean what the writer wants?' },
  { key: 'natural_phrases', question: 'Do the words go together naturally?' },
  { key: 'correct_forms', question: 'Are spelling and word forms right?' },
  { key: 'formal_tone', question: 'Does the style fit an exam essay?' },
  { key: 'sentence_variety', question: 'Do sentences differ in shape and length?' },
  { key: 'complex_sentences', question: 'Do longer sentences hold together?' },
  { key: 'few_errors', question: 'Are most sentences free of errors?' },
  { key: 'verb_forms', question: 'Are tense and agreement right?' },
  { key: 'punctuation_marks', question: 'Are commas and full stops in place?' },
];

/** The analysis reads text only, so anything that needs the chart or diagram is not asked of it. */
const NEEDS_CHART = new Set(['key_features', 'accurate_data', 'wrong_data']);

export const partsFor = (taskType: string, hasChart = false): Entry[] =>
  [...(taskType === 'task_1' ? TASK_1 : TASK_2), ...COMMON].filter((p) => !(hasChart && NEEDS_CHART.has(p.key)));

export const ERROR_SKILLS: { key: string; description: string }[] = [
  { key: 'example_too_general', description: 'an example that names no place, person, case or figure' },
  { key: 'claim_without_reason', description: 'a claim that is not explained or supported' },
  { key: 'off_topic', description: 'a sentence that does not serve the question' },
  { key: 'wrong_data', description: 'a figure or detail reported wrongly (Task 1)' },
  { key: 'forced_linker', description: 'a linking word that is mechanical or wrong for the relation' },
  { key: 'missing_link', description: 'two ideas that need a link and have none' },
  { key: 'unclear_reference', description: '"this", "it" or "they" with no clear referent' },
  { key: 'wrong_word', description: 'a word that does not mean what is intended' },
  { key: 'collocation', description: 'words that do not naturally go together' },
  { key: 'repetition', description: 'the same word or phrase repeated where variety is expected' },
  { key: 'word_form', description: 'the wrong form of a word, such as noun for adjective' },
  { key: 'spelling', description: 'a misspelled word' },
  { key: 'too_informal', description: 'wording too casual for an exam essay' },
  { key: 'articles', description: 'a missing or wrong a, an or the' },
  { key: 'agreement', description: 'subject and verb do not agree' },
  { key: 'tense', description: 'the wrong verb tense or verb form' },
  { key: 'plural', description: 'singular used for plural, or plural for singular' },
  { key: 'prepositions', description: 'a missing or wrong preposition' },
  { key: 'run_on', description: 'sentences joined with only a comma or nothing' },
  { key: 'punctuation', description: 'a punctuation mistake other than a run-on' },
];

export const errorSkillsFor = (taskType: string, hasChart = false) =>
  ERROR_SKILLS.filter((e) => (e.key !== 'wrong_data' || taskType === 'task_1') && !(hasChart && NEEDS_CHART.has(e.key)));
