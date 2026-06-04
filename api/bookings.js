let bookings = []

module.exports = function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    return res.status(204).end()
  }

  if (req.method === 'GET') {
    return res.status(200).json(bookings)
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método não permitido' })
  }

  const {
    name,
    email,
    phone,
    barbershopId,
    barbershopName,
    service,
    price,
    slot,
    date,
    paymentMethod,
    paymentDraft,
  } = req.body || {}

  if (!name || !email || !phone || !barbershopId || !service || !slot || !paymentMethod) {
    return res.status(400).json({ error: 'Dados obrigatórios do agendamento ausentes' })
  }

  const newBooking = {
    id: bookings.length + 1,
    name,
    email,
    phone,
    barbershopId,
    barbershopName,
    service,
    price,
    date,
    slot,
    paymentMethod,
    paymentDraft,
    status: paymentMethod === 'card' ? 'paid' : 'pending_payment',
    createdAt: new Date().toISOString(),
  }

  bookings.push(newBooking)
  return res.status(201).json(newBooking)
}
