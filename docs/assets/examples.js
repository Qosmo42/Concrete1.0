window.examples = {
  "en": {
    "name": "Appointment date correction",
    "language": "en",
    "chunks": [
      {
        "text": "Hi there."
      },
      {
        "text": "I need an appointment."
      },
      {
        "text": "Book the 15th."
      },
      {
        "text": "Sorry, make that the 16th.",
        "pin": true
      },
      {
        "text": "Thanks!"
      }
    ],
    "expected": {
      "day": 16
    }
  },
  "hi": {
    "name": "Appointment date correction",
    "language": "hi",
    "chunks": [
      {
        "text": "नमस्ते।"
      },
      {
        "text": "मुझे अपॉइंटमेंट चाहिए।"
      },
      {
        "text": "१५ तारीख को बुक कीजिए।"
      },
      {
        "text": "माफ़ कीजिए, १६ तारीख को कर दीजिए।",
        "pin": true
      },
      {
        "text": "धन्यवाद।"
      }
    ],
    "expected": {
      "day": 16
    }
  },
  "hinglish": {
    "name": "Appointment date correction",
    "language": "hinglish",
    "chunks": [
      {
        "text": "Hello bhaiya."
      },
      {
        "text": "Appointment book karni hai."
      },
      {
        "text": "15 ko book karo."
      },
      {
        "text": "Actually sorry, 16 ko kar dena.",
        "pin": true
      },
      {
        "text": "Thank you!"
      }
    ],
    "expected": {
      "day": 16
    }
  }
};
