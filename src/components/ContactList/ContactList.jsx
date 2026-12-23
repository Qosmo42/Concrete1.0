import ContactItem from "../ContactItem/ContactItem";
import "./ContactList.css";

export const ContactList = ({
  contacts,
  onDelete,
  onSelectContact,
  onNewContact,
}) => {
  return (
    <div className="contact-list-wrapper">
      <div className="contact-list">
        {contacts.map((contact) => (
          <ContactItem
            key={contact.id}
            contact={contact}
            onDelete={onDelete}
            onSelectContact={onSelectContact}
          />
        ))}
      </div>
      <button type="button" className="btn add-new" onClick={onNewContact}>
        New
      </button>
    </div>
  );
};

export default ContactList;
