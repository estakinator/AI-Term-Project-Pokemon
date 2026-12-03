import { contactConfig } from './contact-config.js';

const form = document.querySelector('#contact-form');
const status = document.querySelector('#contact-status');
const recipient = contactConfig.recipientEmail.trim();

form.addEventListener('submit', event => {
    event.preventDefault();

    if (!recipient || recipient === 'YOUR_EMAIL@example.com') {
        status.textContent = 'Set your email address in contact-config.js before using the contact form.';
        status.dataset.type = 'error';
        return;
    }

    const values = new FormData(form);
    const senderName = String(values.get('name')).trim();
    const senderEmail = String(values.get('email')).trim();
    const subject = String(values.get('subject')).trim();
    const message = String(values.get('message')).trim();
    const body = `${message}\n\n— ${senderName}\nReply to: ${senderEmail}`;
    const mailto = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    status.textContent = 'Your email app is opening with your message. Review it there and press Send.';
    status.dataset.type = 'success';
    window.location.href = mailto;
});
