import { useEffect, useState } from "react";
import { nanoid } from "nanoid";
import ContactList from "./components/ContactList/ContactList";
import ContactForm from "./components/ContactForm/ContactForm";

const INITIAL_STATE = {
  id: "",
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
};

function App() {
  const [arrContacts, setArrContacts] = useState([]);
  const [currentContact, setCurrentContact] = useState(INITIAL_STATE);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const contacts = JSON.parse(localStorage.getItem("contacts"));
    if (!contacts) {
      setArrContacts([]);
    } else {
      setArrContacts(contacts);
    }
    setIsLoaded(true);
  }, []);

  useEffect(() => {
    if (isLoaded) {
      localStorage.setItem("contacts", JSON.stringify(arrContacts));
    }
  }, [arrContacts, isLoaded]);

  function handleSaveContact(contactData) {
    if (contactData.id) {
      const updatedContact = { ...contactData };
      const nextContacts = arrContacts.map((item) =>
        item.id === updatedContact.id ? updatedContact : item,
      );
      setArrContacts(nextContacts);
    } else {
      const newContact = {
        ...contactData,
        id: nanoid(),
      };
      const nextContacts = [...arrContacts, newContact];
      setArrContacts(nextContacts);
    }
  }

  function handleDeleteContact(id) {
    setArrContacts((prevState) =>
      prevState.filter((contact) => contact.id !== id),
    );
    setCurrentContact((prevState) => (prevState?.id === id ? null : prevState));
  }

  function handleSelectContact(id) {
    const contactToEdit = arrContacts.find((contact) => contact.id === id);
    setCurrentContact(contactToEdit ? { ...contactToEdit } : null);
  }

  function handleNewContact() {
    setCurrentContact(null);
  }

  return (
    <>
      <h1 className="page-title">Contact List</h1>
      <div className="contact-wrapper">
        <ContactList
          contacts={arrContacts}
          onDelete={handleDeleteContact}
          onSelectContact={handleSelectContact}
          onNewContact={handleNewContact}
        />

        <ContactForm
          currentContact={currentContact}
          onSave={handleSaveContact}
          onDelete={handleDeleteContact}
        />
      </div>
    </>
  );
}

export default App;
