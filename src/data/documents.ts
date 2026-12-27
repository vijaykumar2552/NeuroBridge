export interface ReadingDocument {
  id: string;
  title: string;
  category: string;
  content: string;
}

export const SAMPLE_DOCUMENTS: ReadingDocument[] = [
  {
    id: 'doc-prototype',
    title: 'About NeuroBridge',
    category: 'Introduction',
    content:
      'NeuroBridge is research software for communicating with eye movements and blinks. Small electrodes near the eyes can measure a signal called the electrooculogram, or EOG. The software looks for four movements in that signal: a look to the left, a look to the right, one deliberate blink, and two blinks in a row. Until a device is connected, a built-in simulator produces the signal, and every screen says so. NeuroBridge does not read thoughts, does not diagnose anything, and is not a medical device.',
  },
  {
    id: 'doc-daily',
    title: 'Before a long session',
    category: 'Care Notes',
    content:
      'Good morning. Please remember to confirm lighting comfort and chair angle before beginning a long communication session. Take brief rest breaks between extended reading passages to prevent eye fatigue. If electrode contact feels loose or itchy, use the Help screen to request a sensor adjustment check. Staying hydrated and comfortable helps maintain consistent focus during practice sessions.',
  },
  {
    id: 'doc-reading',
    title: 'Notes on calm design',
    category: 'Accessibility Essay',
    content:
      'Effective assistive interfaces remove clutter so every control earns its space on screen. Generous spacing around interactive keys reduces accidental selections during row-and-column scanning. Consistent contrast and clear typographic hierarchy help readers track sentences effortlessly on any screen. Feedback should always be immediate, calm, and unambiguous so the user stays confidently in control.',
  },
];
