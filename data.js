export const locations = [
  { id: 1, name: "Main Gate", category: "Gate", lat: 12.9716, lng: 77.5946, timing: "24 hours", contact: "Security: 9000000001" },
  { id: 2, name: "Block A", category: "Academic", lat: 12.9722, lng: 77.5951, timing: "8 AM - 6 PM", contact: "Office: 9000000002" },
  { id: 3, name: "CS Lab", category: "Lab", lat: 12.9725, lng: 77.5958, timing: "9 AM - 5 PM", contact: "Lab Incharge: 9000000003" },
  { id: 4, name: "Central Canteen", category: "Canteen", lat: 12.9719, lng: 77.5962, timing: "7 AM - 9 PM", contact: "9000000004" },
  { id: 5, name: "SBI ATM", category: "ATM", lat: 12.9714, lng: 77.5949, timing: "24 hours", contact: "-" },
  { id: 6, name: "Hostel Block H1", category: "Hostel", lat: 12.9730, lng: 77.5940, timing: "Curfew 10 PM", contact: "Warden: 9000000005" },
  { id: 7, name: "Parking Lot", category: "Parking", lat: 12.9712, lng: 77.5955, timing: "24 hours", contact: "-" },
];

export const lostFound = [
  { id: 1, type: "lost", title: "Black wallet", category: "Wallet", location: "Central Canteen", date: "Oct 5" },
  { id: 2, type: "found", title: "Blue water bottle", category: "Bottle", location: "CS Lab", date: "Oct 6", question: "What sticker is on the bottle?" },
  { id: 3, type: "found", title: "ID Card (Roll 21CS045)", category: "ID Card", location: "Main Gate", date: "Oct 6", question: "What is your department?" },
  { id: 4, type: "lost", title: "Calculator Casio fx-991", category: "Electronics", location: "Block A", date: "Oct 4" },
];

export const rides = [
  { id: 1, from: "Main Gate", to: "Railway Station", time: "Fri 5:00 PM", seats: 3, fare: 240, driver: "Arjun", womenOnly: false, members: 1 },
  { id: 2, from: "Hostel Block H1", to: "City Mall", time: "Sat 11:00 AM", seats: 2, fare: 180, driver: "Priya", womenOnly: true, members: 2 },
  { id: 3, from: "Parking Lot", to: "Airport", time: "Sun 6:30 AM", seats: 4, fare: 800, driver: "Rahul", womenOnly: false, members: 1 },
];

export const wardens = {
  "Hostel Block H1": { name: "Mr. Suresh Kumar", email: "suresh@college.edu", phone: "9000000005" },
  "Hostel Block H2": { name: "Mrs. Lakshmi Devi", email: "lakshmi@college.edu", phone: "9000000006" },
  "Academic Block A": { name: "Dr. Ramesh Rao", email: "ramesh@college.edu", phone: "9000000007" },
};

export const officials = [
  { id: "boys", title: "Warden - Boys Hostel", block: "Hostel Block H1" },
  { id: "girls", title: "Warden - Girls Hostel", block: "Hostel Block H2" },
];

export const complaintTypes = ["Wi-Fi", "Water", "Electricity", "Mess", "Cleanliness"];

export const complaints = [
  { id: 1, block: "Hostel Block H1", type: "Wi-Fi", text: "Wi-Fi not working on 2nd floor", status: "In progress", priority: "High", votes: 7 },
  { id: 2, block: "Hostel Block H1", type: "Water", text: "No hot water in mornings", status: "Raised", priority: "Medium", votes: 3 },
  { id: 3, block: "Hostel Block H2", type: "Electricity", text: "Corridor lights flickering", status: "Resolved", priority: "Low", votes: 2 },
  { id: 4, block: "Academic Block A", type: "Cleanliness", text: "Washroom needs cleaning", status: "Reopened", priority: "Medium", votes: 5 },
];

export const materials = [
  { id: 1, title: "Computer Networks - Unit 3 Notes", dept: "CSE", sem: 5, subject: "CN", type: "Notes", votes: 24 },
  { id: 2, title: "DBMS Previous Paper 2024", dept: "CSE", sem: 4, subject: "DBMS", type: "Paper", votes: 18 },
  { id: 3, title: "Digital Electronics PPT", dept: "ECE", sem: 3, subject: "DE", type: "PPT", votes: 11 },
  { id: 4, title: "Software Engineering Notes", dept: "CSE", sem: 6, subject: "SE", type: "Notes", votes: 15 },
];

export const listings = [
  { id: 1, title: "Hero Cycle", price: 2500, category: "Vehicles", condition: "Good", block: "Hostel Block H1", seller: "Karthik" },
  { id: 2, title: "Engineering Drawing Kit", price: 0, category: "Books", condition: "Fair", block: "Hostel Block H2", seller: "Sneha" },
  { id: 3, title: "Study Table Lamp", price: 300, category: "Electronics", condition: "Like new", block: "Hostel Block H1", seller: "Vikram" },
  { id: 4, title: "Data Structures Textbook", price: 150, category: "Books", condition: "Good", block: "Hostel Block H2", seller: "Meena" },
];

export const chatSeed = [
  { id: 1, user: "Arjun", text: "Anyone going to the fest meeting?" },
  { id: 2, user: "Priya", text: "Yes, 4 PM at Block A!" },
  { id: 3, user: "Rahul", text: "Library closes early today btw." },
];
