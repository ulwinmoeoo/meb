-- What the customer needs at an ATM without a card, as JSON {bank, phone, code}; the owner fills it in
ALTER TABLE orders ADD COLUMN atm TEXT;
