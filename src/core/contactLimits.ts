// Longest values the contact form takes: the form caps typing at these and the API enforces them.
export const CONTACT_LIMITS = { name: 100, subject: 150, message: 5000 } as const;
