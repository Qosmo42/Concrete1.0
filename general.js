const express = require('express');
const axios = require('axios');
let books = require("./booksdb.js");
let isValid = require("./auth_users.js").isValid;
let users = require("./auth_users.js").users;
const public_users = express.Router();

const BASE_URL = "http://localhost:5000";

// Register a new user
public_users.post("/register", (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ message: "Username and password are required." });
  }

  if (isValid(username)) {
    return res.status(409).json({ message: "User already exists!" });
  }

  users.push({ username, password });
  return res.status(200).json({ message: "User successfully registered. Now you can login" });
});

// Task 10: Get the book list available in the shop (Async/Await)
public_users.get("/", async (req, res) => {
  try {
    const getBooks = () =>
      new Promise((resolve) => {
        resolve(books);
      });
    const bookList = await getBooks();
    return res.status(200).send(JSON.stringify(bookList, null, 4));
  } catch (error) {
    return res.status(500).json({ message: "Error retrieving books", error: error.message });
  }
});

// Task 11: Get book details based on ISBN (Promise)
public_users.get("/isbn/:isbn", (req, res) => {
  const isbn = req.params.isbn;
  const getBookByISBN = new Promise((resolve, reject) => {
    if (books[isbn]) {
      resolve(books[isbn]);
    } else {
      reject(new Error("Book not found"));
    }
  });

  getBookByISBN
    .then((book) => res.status(200).json(book))
    .catch((err) => res.status(404).json({ message: err.message }));
});

// Task 12: Get book details based on author (Async/Await)
public_users.get("/author/:author", async (req, res) => {
  const author = req.params.author;
  try {
    const getBooksByAuthor = () =>
      new Promise((resolve, reject) => {
        const filteredBooks = Object.values(books).filter(
          (book) => book.author.toLowerCase() === author.toLowerCase()
        );
        if (filteredBooks.length > 0) {
          resolve(filteredBooks);
        } else {
          reject(new Error("No books found for this author"));
        }
      });

    const result = await getBooksByAuthor();
    return res.status(200).json(result);
  } catch (error) {
    return res.status(404).json({ message: error.message });
  }
});

// Task 13: Get all books based on title (Promise)
public_users.get("/title/:title", (req, res) => {
  const title = req.params.title;
  const getBooksByTitle = new Promise((resolve, reject) => {
    const filteredBooks = Object.values(books).filter(
      (book) => book.title.toLowerCase() === title.toLowerCase()
    );
    if (filteredBooks.length > 0) {
      resolve(filteredBooks);
    } else {
      reject(new Error("No books found with this title"));
    }
  });

  getBooksByTitle
    .then((result) => res.status(200).json(result))
    .catch((err) => res.status(404).json({ message: err.message }));
});

// Get book review
public_users.get("/review/:isbn", (req, res) => {
  const isbn = req.params.isbn;
  if (books[isbn]) {
    return res.status(200).json(books[isbn].reviews);
  }
  return res.status(404).json({ message: "Book not found" });
});

// Axios client helper functions (Tasks 10-13)
const fetchAllBooks = async () => {
  const response = await axios.get(`${BASE_URL}/`);
  return response.data;
};

const fetchBookByISBN = (isbn) => {
  return axios.get(`${BASE_URL}/isbn/${isbn}`).then((res) => res.data);
};

const fetchBooksByAuthor = async (author) => {
  const response = await axios.get(`${BASE_URL}/author/${encodeURIComponent(author)}`);
  return response.data;
};

const fetchBooksByTitle = (title) => {
  return axios.get(`${BASE_URL}/title/${encodeURIComponent(title)}`).then((res) => res.data);
};

module.exports.general = public_users;
module.exports.fetchAllBooks = fetchAllBooks;
module.exports.fetchBookByISBN = fetchBookByISBN;
module.exports.fetchBooksByAuthor = fetchBooksByAuthor;
module.exports.fetchBooksByTitle = fetchBooksByTitle;
