const tabButtons = [...document.querySelectorAll('.tab-links')];
const tabPanels = [...document.querySelectorAll('.tab-contents')];

function selectTab(selectedButton) {
  tabButtons.forEach((button) => {
    const isSelected = button === selectedButton;
    button.classList.toggle('active-link', isSelected);
    button.setAttribute('aria-selected', String(isSelected));
    button.tabIndex = isSelected ? 0 : -1;
  });

  tabPanels.forEach((panel) => {
    const isSelected = panel.id === selectedButton.dataset.tab;
    panel.classList.toggle('active-tab', isSelected);
    panel.hidden = !isSelected;
  });
}

tabButtons.forEach((button, index) => {
  button.addEventListener('click', () => selectTab(button));
  button.addEventListener('keydown', (event) => {
    let nextIndex;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabButtons.length;
    if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabButtons.length) % tabButtons.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = tabButtons.length - 1;
    if (nextIndex === undefined) return;

    event.preventDefault();
    tabButtons[nextIndex].focus();
    selectTab(tabButtons[nextIndex]);
  });
});

const sideMenu = document.getElementById('sidemenu');
const menuToggle = document.querySelector('.menu-toggle');
const menuClose = document.querySelector('.menu-close');

function closeMenu() {
  sideMenu.classList.remove('is-open');
  menuToggle.setAttribute('aria-expanded', 'false');
}

menuToggle.addEventListener('click', () => {
  const isOpen = menuToggle.getAttribute('aria-expanded') === 'true';
  sideMenu.classList.toggle('is-open', !isOpen);
  menuToggle.setAttribute('aria-expanded', String(!isOpen));
});

menuClose.addEventListener('click', closeMenu);
sideMenu.querySelectorAll('a').forEach((link) => link.addEventListener('click', closeMenu));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true') {
    closeMenu();
    menuToggle.focus();
  }
});

const contactForm = document.forms['submit-to-google-sheet'];
const formStatus = document.getElementById('msg');
let isSubmitting = false;

function showFormStatus(message, kind) {
  formStatus.textContent = message;
  formStatus.className = `form-status ${kind}`;
}

if (contactForm) {
  contactForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    const submitButton = contactForm.querySelector('button[type="submit"]');
    const fields = new FormData(contactForm);
    isSubmitting = true;
    submitButton.disabled = true;
    showFormStatus('Sending your message…', 'is-pending');

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: fields.get('Name'),
          email: fields.get('Email'),
          subject: fields.get('Subject'),
          message: fields.get('Message')
        })
      });
      const result = await response.json().catch(() => null);

      if (!response.ok || !result || result.status !== 'success') {
        throw new Error((result && result.error) || 'The contact service could not confirm delivery.');
      }

      contactForm.reset();
      showFormStatus('Your message was sent successfully.', 'is-success');
    } catch (error) {
      showFormStatus(error.message || 'We could not send your message. Please try again later.', 'is-error');
    } finally {
      isSubmitting = false;
      submitButton.disabled = false;
    }
  });
}
