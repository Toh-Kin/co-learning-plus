// Sample data for M1. All people are fictional. Dates are "days from today", so the samples never get old.
window.CLP_SAMPLE = {
  me: "u1",
  users: { u1: "C. Mugisha", u2: "A. Mukamana", u3: "J. Uwase", u4: "P. Habimana", u5: "E. Niyonsenga" },
  // The wording and the short names are waiting for final confirmation.
  criteria: [
    { no: 1, name: "Links", good: "Learning links to past and next lessons", improvement: "Make links to past and next learning clearer" },
    { no: 2, name: "Pace", good: "Lesson pace keeps learners engaged", improvement: "Adjust timing to keep learners engaged" },
    { no: 3, name: "Questions", good: "Questions focus on the main lesson task", improvement: "Use more questions linked to the main task" },
    { no: 4, name: "Resources", good: "Resources fit learners' needs", improvement: "Match resources more closely to learner needs" },
    { no: 5, name: "Checking understanding", good: "Learners' understanding is checked during activities", improvement: "Check learners' understanding more often" },
    { no: 6, name: "Support", good: "Support matches different learner needs", improvement: "Target support more clearly to learners' needs" },
    { no: 7, name: "Deep learning", good: "Activities build deep understanding", improvement: "Add more chances to build deep understanding" }
  ],
  lessons: [
    { id: "L1", theme: "Fractions: equal parts", subject: "Maths", grade: "P4", teacher: "u2", cpdInDays: 3, state: "Before", video: "l5QGeScx6ME",
      focus: "how pupils explain their ideas", aim: "Pupils can show halves and quarters with equal parts.", joined: false, reflected: false },
    { id: "L2", theme: "Reading: finding the main idea", subject: "English", grade: "P5", teacher: "u3", cpdInDays: -2, state: "Reflection", video: "l5QGeScx6ME",
      focus: "how the teacher asks questions", aim: "Pupils can say the main idea of a short text.", joined: true, reflected: false },
    { id: "L3", theme: "Plants: parts and jobs", subject: "Science", grade: "P6", teacher: "u5", cpdInDays: -23, state: "Done", video: "l5QGeScx6ME",
      focus: "", aim: "Pupils can name four parts of a plant and their jobs.", joined: true, reflected: true },
    { id: "L4", theme: "Shapes around us", subject: "Maths", grade: "P2", teacher: "u4", cpdInDays: 9, state: "Before", video: "l5QGeScx6ME",
      focus: "how pupils use real objects", aim: "Pupils can name four shapes in the classroom.", joined: false, reflected: false },
    { id: "L5", theme: "Speaking: my family", subject: "English", grade: "P3", teacher: "u2", cpdInDays: 0, state: "Discussion", video: "l5QGeScx6ME",
      focus: "how many pupils speak", aim: "Pupils can say three sentences about their family.", joined: false, reflected: false }
  ],
  comments: [
    { id: "c1", lesson: "L1", sec: 134, criterion: 5, type: "Good", text: "Asked pupils to explain", author: "u3", likes: ["u2", "u4", "u5"], replies: [{ id: "r1", text: "Yes, and she waited for answers.", author: "u4" }] },
    { id: "c2", lesson: "L1", sec: 460, criterion: 5, type: "Improvement", text: "Checked a few pupils only", author: "u1", likes: ["u3"], replies: [] },
    { id: "c3", lesson: "L1", sec: 305, criterion: 2, type: "Good", text: "Short tasks kept everyone busy", author: "u4", likes: [], replies: [] },
    { id: "c4", lesson: "L1", sec: 702, criterion: 4, type: "Improvement", text: "The paper strips were small. Pupils at the back could not see them.", author: "u5", likes: ["u4"], replies: [] },
    { id: "c5", lesson: "L2", sec: 200, criterion: 3, type: "Good", text: "The questions went back to the main idea", author: "u1", likes: ["u2"], replies: [] },
    { id: "c6", lesson: "L2", sec: 515, criterion: 6, type: "Improvement", text: "Some pupils needed help with new words", author: "u4", likes: [], replies: [] },
    { id: "c7", lesson: "L3", sec: 181, criterion: 4, type: "Good", text: "Used real plants from the garden", author: "u1", likes: ["u3", "u4"], replies: [] },
    { id: "c8", lesson: "L5", sec: 96, criterion: 7, type: "Good", text: "Pupils used their own words", author: "u3", likes: [], replies: [] }
  ]
};
