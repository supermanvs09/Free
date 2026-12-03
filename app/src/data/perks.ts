// "Waiting? Play" — the games guests see on their order page while the kitchen cooks.
// Edit this file to change the quiz, the Spin & Win prizes and the rewards card.
// Every prize here is a promise the café keeps at the counter: staff check the
// guest's screen and apply it by hand, so only list what the team knows about.
// Text is given in English, Hindi and Telugu (same order as the language picker).
import type { Lang } from '../lib/types'

export type Localized = Record<Lang, string>

export interface QuizQuestion {
  question: Localized
  options: Localized[]
  /** Index into options. */
  answer: number
}

export const QUIZ: QuizQuestion[] = [
  {
    question: { en: 'Which spice gives Elaichi Tea its name?', hi: 'इलायची चाय का नाम किस मसाले से है?', te: 'ఇలాచీ టీకి ఆ పేరు ఏ మసాలా వల్ల వచ్చింది?' },
    options: [
      { en: 'Cardamom', hi: 'इलायची', te: 'యాలకులు' },
      { en: 'Clove', hi: 'लौंग', te: 'లవంగం' },
      { en: 'Cinnamon', hi: 'दालचीनी', te: 'దాల్చిన చెక్క' },
    ],
    answer: 0,
  },
  {
    question: { en: 'Ragi Java is made from which grain?', hi: 'रागी जावा किस अनाज से बनता है?', te: 'రాగి జావ ఏ ధాన్యంతో చేస్తారు?' },
    options: [
      { en: 'Rice', hi: 'चावल', te: 'బియ్యం' },
      { en: 'Finger millet', hi: 'रागी (मंडुआ)', te: 'రాగులు' },
      { en: 'Wheat', hi: 'गेहूँ', te: 'గోధుమ' },
    ],
    answer: 1,
  },
  {
    question: { en: 'What goes on top of a cappuccino?', hi: 'कैपुचीनो के ऊपर क्या होता है?', te: 'కాపుచీనో పైన ఏం ఉంటుంది?' },
    options: [
      { en: 'Whipped cream', hi: 'व्हिप्ड क्रीम', te: 'విప్డ్ క్రీమ్' },
      { en: 'Ice', hi: 'बर्फ़', te: 'ఐస్' },
      { en: 'Milk foam', hi: 'दूध का झाग', te: 'పాల నురుగు' },
    ],
    answer: 2,
  },
  {
    question: { en: 'Makhana are the seeds of which plant?', hi: 'मखाना किस पौधे के बीज हैं?', te: 'మఖానా ఏ మొక్క గింజలు?' },
    options: [
      { en: 'Lotus', hi: 'कमल', te: 'తామర' },
      { en: 'Sunflower', hi: 'सूरजमुखी', te: 'పొద్దుతిరుగుడు' },
      { en: 'Coconut', hi: 'नारियल', te: 'కొబ్బరి' },
    ],
    answer: 0,
  },
  {
    question: { en: 'How many shots are in our Double Shot espresso?', hi: 'हमारे डबल शॉट एस्प्रेसो में कितने शॉट हैं?', te: 'మా డబుల్ షాట్ ఎస్ప్రెస్సోలో ఎన్ని షాట్లు?' },
    options: [
      { en: 'One', hi: 'एक', te: 'ఒకటి' },
      { en: 'Two', hi: 'दो', te: 'రెండు' },
      { en: 'Three', hi: 'तीन', te: 'మూడు' },
    ],
    answer: 1,
  },
]

export interface Prize {
  label: Localized
  /** Relative chance. 0 = never. */
  weight: number
  /** false for "no prize" slices. */
  win: boolean
  /** Slice colour on the wheel. */
  color: string
}

export const SPIN_PRIZES: Prize[] = [
  { label: { en: '₹10 off', hi: '₹10 की छूट', te: '₹10 తగ్గింపు' }, weight: 3, win: true, color: '#d4ad5a' },
  { label: { en: 'Try again', hi: 'फिर कोशिश', te: 'మళ్ళీ ప్రయత్నించండి' }, weight: 4, win: false, color: '#f7edd2' },
  { label: { en: 'Free cookie', hi: 'फ़्री कुकी', te: 'ఫ్రీ కుకీ' }, weight: 2, win: true, color: '#0b1d4a' },
  { label: { en: 'Try again', hi: 'फिर कोशिश', te: 'మళ్ళీ ప్రయత్నించండి' }, weight: 4, win: false, color: '#f4eddd' },
  { label: { en: '5% off', hi: '5% की छूट', te: '5% తగ్గింపు' }, weight: 3, win: true, color: '#c09440' },
  { label: { en: 'Free scoop', hi: 'फ़्री स्कूप', te: 'ఫ్రీ స్కూప్' }, weight: 2, win: true, color: '#1d2b55' },
]

export const REWARDS = {
  /** Orders (on one phone) needed for the reward. */
  goal: 6,
  reward: { en: 'a free Ginger Tea', hi: 'एक फ़्री जिंजर चाय', te: 'ఒక ఫ్రీ జింజర్ టీ' } as Localized,
}

/** Picture used for the sliding puzzle (from public/). */
export const PUZZLE_IMAGE = 'menu/cappuccino.webp'
