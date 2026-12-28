/**
 * Chai Spy word list. Edit freely.
 *
 * Rules:
 *  - Every category needs at least 6 words: a caught impostor guesses from
 *    6 choices (the secret word + 5 others from the same category).
 *  - Keep words office-safe and well known.
 */
export const WORDS: Record<string, string[]> = {
  "Snacks": ["Samosa", "Pakora", "Biscuit", "Popcorn", "Sandwich", "Momos"],
  "Drinks": ["Chai", "Coffee", "Lassi", "Lemonade", "Coconut water", "Hot chocolate"],
  "Office things": ["Stapler", "Whiteboard", "Printer", "Sticky note", "Laptop", "Lanyard"],
  "Fruits": ["Mango", "Banana", "Watermelon", "Pineapple", "Guava", "Grapes"],
  "Animals": ["Elephant", "Peacock", "Penguin", "Giraffe", "Tortoise", "Kangaroo"],
  "Sports": ["Cricket", "Football", "Badminton", "Chess", "Tennis", "Kabaddi"],
  "Places": ["Beach", "Airport", "Library", "Railway station", "Museum", "Hill station"],
  "Kitchen": ["Pressure cooker", "Spatula", "Tawa", "Rolling pin", "Kettle", "Blender"],
  "Weather": ["Monsoon", "Rainbow", "Thunder", "Fog", "Heatwave", "Hailstorm"],
  "Hobbies": ["Painting", "Gardening", "Photography", "Cycling", "Baking", "Karaoke"],
};

export interface WordEntry {
  word: string;
  category: string;
}

export const WORD_LIST: WordEntry[] = Object.entries(WORDS).flatMap(([category, words]) =>
  words.map((word) => ({ word, category })),
);
