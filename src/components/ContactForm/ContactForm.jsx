import { useState, useEffect } from "react";
import "./ContactForm.css";

const INITIAL_STATE = {
  id: "",
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
};

export const ContactForm = ({ currentContact, onSave, onDelete }) => {
  const [form, setForm] = useState({ ...INITIAL_STATE, ...currentContact });

  useEffect(() => {
    if (!currentContact) {
      setForm({ ...INITIAL_STATE });
    } else {
      setForm({ ...currentContact });
    }
  }, [currentContact]);

  const onInputChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const onDeleteContact = () => {
    onDelete(form.id);
  };

  const onFormSubmit = (event) => {
    event.preventDefault();
    const { id, firstName, lastName, email, phone } = form;
    onSave({ id, firstName, lastName, email, phone });
    if(!currentContact){
      setForm({ ...INITIAL_STATE });
    }
  };

  const clearField = (event) => {
    const name = event.currentTarget.dataset.name;
    setForm((prev) => ({
      ...prev,
      [name]: "",
    }));
  };

  return (
    <form className="contact-form" onSubmit={onFormSubmit}>
      <div className="form-row">
        <input
          type="text"
          name="firstName"
          placeholder="First Name"
          value={form.firstName}
          onChange={onInputChange}
        />
        <button
          type="button"
          className="clear-btn"
          data-name="firstName"
          onClick={clearField}
        >
          X
        </button>
      </div>

      <div className="form-row">
        <input
          type="text"
          name="lastName"
          placeholder="Last Name"
          value={form.lastName}
          onChange={onInputChange}
        />
        <button
          type="button"
          className="clear-btn"
          data-name="lastName"
          onClick={clearField}
        >
          X
        </button>
      </div>

      <div className="form-row">
        <input
          type="text"
          name="email"
          placeholder="E-mail"
          value={form.email}
          onChange={onInputChange}
        />
        <button
          type="button"
          className="clear-btn"
          data-name="email"
          onClick={clearField}
        >
          X
        </button>
      </div>

      <div className="form-row">
        <input
          type="text"
          name="phone"
          placeholder="Phone"
          value={form.phone}
          onChange={onInputChange}
        />
        <button
          type="button"
          className="clear-btn"
          data-name="phone"
          onClick={clearField}
        >
          X
        </button>
      </div>

      <button className="btn">{currentContact ? "Update" : "Save"}</button>
      {currentContact && (
        <button type="button" className="btn" onClick={onDeleteContact}>
          Delete
        </button>
      )}
    </form>
  );
};

export default ContactForm;
