// Unit names and portraits (v83): every unit gets a first name, a surname and one of David's 100 portraits
// (assets/portraits.jpg, a 10 x 10 sheet cut by tools/make-portraits.py). An Infantry squad's are its commander's.
// The first name follows the portrait (male or female, judged from the picture). No three.js.

export const MALE = [
  'Liam', 'Noah', 'Oliver', 'James', 'William', 'Henry', 'Lucas', 'Benjamin', 'Theodore', 'Jack',
  'Alexander', 'Sebastian', 'Ethan', 'Owen', 'Samuel', 'Jacob', 'Julian', 'Leo', 'Gabriel', 'Thomas',
  'Lukas', 'Matteo', 'Henrik', 'Soren', 'Nikola', 'Olivier', 'Kasper', 'Emil', 'Stefan', 'Viktor',
  'Wei', 'Hao', 'Jian', 'Chen', 'Min-jun', 'Seo-jun', 'Ji-hoon', 'Hyun', 'Haruto', 'Ren',
  'Kenji', 'Daiki', 'Aarav', 'Vihaan', 'Arjun', 'Rohan', 'Dev', 'Minh', 'Hoang', 'Tuan',
  'Tariq', 'Amir', 'Zain', 'Riku', 'Kaito', 'Mateo', 'Santiago', 'Sebastián', 'Alejandro', 'Diego',
  'Nicolás', 'Emiliano', 'Joaquín', 'Carlos', 'Luis', 'Javier', 'Miguel', 'Rafael', 'Andres', 'Fernando',
  'Eduardo', 'Hector', 'Ricardo', 'Kwame', 'Kofi', 'Chinedu', 'Emeka', 'Tunde', 'Sekou', 'Mamadou',
  'Idrissa', 'Amadou', 'Jabari', 'Zuberi', 'Kamau', 'Juma', 'Baraka', 'Themba', 'Sipho', 'Thabo',
  'Mandla', 'Sibusiso', 'Abubakar', 'Ibrahim', 'Musa', 'Yusuf', 'Malik',
];
export const FEMALE = [
  'Olivia', 'Emma', 'Charlotte', 'Amelia', 'Sophia', 'Ava', 'Mia', 'Evelyn', 'Harper', 'Eleanor',
  'Chloe', 'Violet', 'Penelope', 'Abigail', 'Hazel', 'Nora', 'Lily', 'Aurora', 'Grace', 'Isla',
  'Freya', 'Astrid', 'Chiara', 'Giulia', 'Camille', 'Anouk', 'Katrin', 'Zofia', 'Maja', 'Elena',
  'Mei', 'Xiu', 'Lin', 'Jing', 'Seo-yeon', 'Ji-woo', 'Ha-eun', 'Min-seo', 'Yui', 'Aoi',
  'Hina', 'Sakura', 'Ananya', 'Diya', 'Priya', 'Kavya', 'Sana', 'Linh', 'Mai', 'Thảo',
  'Yasmin', 'Nadia', 'Layla', 'Hana', 'Rin', 'Sofía', 'Isabella', 'Valentina', 'Camila', 'Valeria',
  'Lucía', 'Martina', 'Mariana', 'Gabriela', 'Daniela', 'Victoria', 'Natalia', 'Carmen', 'Rosa', 'Beatriz',
  'Teresa', 'Paloma', 'Marisol', 'Ximena', 'Ama', 'Akosua', 'Abena', 'Ngozi', 'Chidinma', 'Funke',
  'Amina', 'Fatou', 'Mariama', 'Awa', 'Zuri', 'Nia', 'Makena', 'Wanjiku', 'Eshe', 'Thandiwe',
  'Lindiwe', 'Zanele', 'Naledi', 'Buhle', 'Zainab', 'Halima', 'Khadija', 'Safiya', 'Amara',
];
export const SURNAMES = [
  'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Miller', 'Davis', 'Wilson', 'Anderson', 'Taylor',
  'Thomas', 'Moore', 'Martin', 'Jackson', 'Thompson', 'White', 'Harris', 'Clark', 'Lewis', 'Robinson',
  'Walker', 'Young', 'Allen', 'King', 'Wright', 'Scott', 'Hill', 'Green', 'Adams', 'Baker',
  'Nelson', 'Carter', 'Mitchell', 'Roberts', 'Turner', 'Phillips', 'Campbell', 'Parker', 'Evans', 'Edwards',
  'Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Schulz', 'Hoffmann',
  'Rossi', 'Russo', 'Ferrari', 'Esposito', 'Bianchi', 'Romano', 'Colombo', 'Ricci', 'Marino', 'Greco',
  'Dubois', 'Laurent', 'Lefebvre', 'Moreau', 'Simon', 'Michel', 'Roux', 'Bertrand', 'Kowalski', 'Nowak',
  'Wiśniewski', 'Wójcik', 'Kowalczyk', 'Kamiński', 'Lewandowski', 'Lindqvist', 'Johansson', 'Jensen', 'Hansen', 'Novak',
  'Wang', 'Li', 'Zhang', 'Liu', 'Chen', 'Yang', 'Huang', 'Zhao', 'Wu', 'Zhou',
  'Kim', 'Lee', 'Park', 'Choi', 'Jeong', 'Kang', 'Cho', 'Yoon', 'Sato', 'Suzuki',
  'Takahashi', 'Tanaka', 'Watanabe', 'Ito', 'Yamamoto', 'Patel', 'Sharma', 'Singh', 'Kumar', 'Gupta',
  'Verma', 'Reddy', 'Nguyen', 'Tran', 'Le', 'Pham', 'Hoang', 'Vu', 'Dang', 'Bui',
  'García', 'Rodríguez', 'Martínez', 'Hernández', 'López', 'González', 'Pérez', 'Sánchez', 'Ramírez', 'Torres',
  'Flores', 'Rivera', 'Gómez', 'Díaz', 'Reyes', 'Morales', 'Cruz', 'Ortiz', 'Gutiérrez', 'Chávez',
  'Ramos', 'Vargas', 'Castillo', 'Jiménez', 'Mendoza', 'Romero', 'Herrera', 'Medina', 'Aguilar', 'Castro',
  'Ruiz', 'Alvarez', 'Fernandez', 'Moreno', 'Muñoz', 'Alonso', 'Navarro', 'Dominguez', 'Gil', 'Serrano',
  'Mensah', 'Okafor', 'Adeyemi', 'Diallo', 'Traoré', 'Ndiaye', 'Sow', 'Kamau', 'Mwangi', 'Otieno',
  'Osei', 'Appiah', 'Boateng', 'Acheampong', 'Owusu', 'Nkosi', 'Dlamini', 'Ndlovu', 'Khumalo', 'Mokoena',
  'Abubakar', 'Ibrahim', 'Mohammed', 'Hassan', 'Bello', 'Eze', 'Nwosu', 'Balogun', 'Bankole', 'Cissé',
  'Touré', 'Keita', 'Coulibaly', 'Konaté', 'Bamba', 'Kiprop', 'Korir', 'Omondi', 'Moyo', 'Sibanda',
];
// Portraits (0-99, row by row) of women; the rest are men.
export const FEMALE_PORTRAITS = new Set([1, 3, 5, 7, 10, 12, 14, 17, 19, 22, 25, 28, 31, 33, 35, 38, 42, 45, 47, 50, 53, 56, 59, 61, 63, 66, 68, 71, 73, 75, 77, 80, 83, 86, 88, 93, 95, 97, 99]);
export const PORTRAITS = 100;

const pick = a => a[Math.floor(Math.random() * a.length)];

// Gives the unit `portrait` (0-99) and `name`. `used` (a Set per side) keeps portraits from repeating on a side
// until all 100 are in use; names are random.
export function nameUnit(u, used) {
  let free = [];
  for (let i = 0; i < PORTRAITS; i++) if (!used?.has(i)) free.push(i);
  if (!free.length) { used?.clear(); free = [...Array(PORTRAITS).keys()]; }
  u.portrait = pick(free);
  used?.add(u.portrait);
  u.name = pick(FEMALE_PORTRAITS.has(u.portrait) ? FEMALE : MALE) + ' ' + pick(SURNAMES);
  return u;
}

// CSS for showing portrait i out of the sheet (a 10 x 10 grid).
export function portraitStyle(i) {
  return `background-image:url(assets/portraits.jpg);background-size:1000% 1000%;background-position:${(i % 10) * 100 / 9}% ${Math.floor(i / 10) * 100 / 9}%`;
}
