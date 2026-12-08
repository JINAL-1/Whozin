
export function getTodayDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = parts.find((part) => part.type === "year").value;
  const month = parts.find((part) => part.type === "month").value;
  const day = parts.find((part) => part.type === "day").value;

  return `${year}-${month}-${day}`;
}

// Check whether the entered location includes Thunder Bay
export function isThunderBayLocation(location) {
  return /\bThunder\s+Bay\b/i.test(location.trim());
}

// Check whether the date is a valid calendar date
function isValidDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }

  const parsedDate = new Date(`${date}T00:00:00Z`);

  return (
    !Number.isNaN(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === date
  );
}

export function validateEvent(form) {
  const errors = {};

  // Event title validation
  if (!form.title?.trim()) {
    errors.title = "Event title is required.";
  }

  // Description validation
  if (!form.description?.trim()) {
    errors.description = "Description is required.";
  }

  // Event date validation
  if (!form.date) {
    errors.date = "Event date is required.";
  } else if (!isValidDate(form.date)) {
    errors.date = "Enter a valid event date.";
  } else if (form.date < getTodayDate()) {
    errors.date = "Event date cannot be in the past.";
  }

  // Event time validation
  if (!form.time) {
    errors.time = "Event time is required.";
  } else if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.time)) {
    errors.time = "Enter a valid event time.";
  }

  // Thunder Bay location validation
  if (!form.location?.trim()) {
    errors.location = "Location is required.";
  } else if (!isThunderBayLocation(form.location)) {
    errors.location =
      "Events must be located in Thunder Bay, Ontario.";
  }

  // Ticket type validation
  if (!["free", "paid"].includes(form.ticketType)) {
    errors.ticketType = "Select a valid ticket option.";
  }

  // Optional event image URL validation
  if (form.image?.trim()) {
    try {
      const url = new URL(form.image);

      if (!["http:", "https:"].includes(url.protocol)) {
        errors.image =
          "Enter a valid HTTP or HTTPS image URL.";
      }
    } catch {
      errors.image = "Enter a valid image URL.";
    }
  }

  return errors;
}
