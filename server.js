const express = require('express')
const cors = require('cors')

const app = express()
app.use(cors())
app.use(express.json())

let bookings = []

app.post('/bookings', (req, res) => {
  const { name, email, phone, barbershopId, barbershopName, service, price, slot, date, paymentMethod, paymentDraft } = req.body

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
  res.status(201).json(newBooking)
})

app.get('/bookings', (req, res) => {
  res.json(bookings)
})

const PORT = 3001
app.listen(PORT, () => {
  console.log(`Servidor rodando na porta ${PORT}`)
})
