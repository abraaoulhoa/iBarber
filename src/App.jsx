import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  ArrowLeft,
  CalendarClock,
  Check,
  CreditCard,
  Heart,
  LocateFixed,
  MapPin,
  MessageCircle,
  PanelRightClose,
  PanelRightOpen,
  Search,
  Star,
  Store,
  Wallet,
} from 'lucide-react'
import { barbershops, calculateDistance } from './data/barbershops'

const fallbackLocation = {
  lat: -22.8542,
  lng: -46.319,
  label: 'Centro de Extrema',
  accuracy: null,
}

const formatCurrency = (value) =>
  new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value)

const serviceFilters = ['Todos', 'Corte', 'Barba', 'Corte + Barba', 'Fade', 'Premium']

const sortOptions = [
  { value: 'distance', label: 'Mais próximas' },
  { value: 'rating', label: 'Melhor avaliadas' },
  { value: 'price', label: 'Menor preço' },
  { value: 'slot', label: 'Mais cedo disponível' },
]

const bookingsApiUrl = import.meta.env.DEV ? 'http://localhost:3001/bookings' : '/api/bookings'

const dateOptions = [
  { value: 'today', label: 'Hoje' },
  { value: 'tomorrow', label: 'Amanhã' },
  { value: 'saturday', label: 'Sábado' },
]

const getLowestPrice = (shop) => Math.min(...shop.services.map((service) => service.price))

const getFirstSlotValue = (shop) => {
  const [hour, minute] = shop.availableSlots[0].split(':').map(Number)
  return hour * 60 + minute
}

const getSlotsForDate = (shop, date) => {
  if (date === 'tomorrow') return shop.availableSlots.slice(1).concat(shop.availableSlots.slice(0, 1))
  if (date === 'saturday') return shop.availableSlots.filter((_, index) => index % 2 === 0)
  return shop.availableSlots
}

const getPhoneDigits = (value) => value.replace(/\D/g, '')

const formatPhone = (value) => {
  const digits = getPhoneDigits(value).slice(0, 11)

  if (digits.length <= 2) return digits
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
}

const parseTimeToMinutes = (time) => {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

const getOpenStatus = (shop) => {
  const now = new Date()
  const day = now.getDay()
  const minutes = now.getHours() * 60 + now.getMinutes()
  const closedOnSunday = day === 0
  const opensOnTuesday = shop.workingHours.includes('Ter-Sáb')
  const closedOnMonday = opensOnTuesday && day === 1
  const isSaturday = day === 6
  const match = shop.workingHours.match(/(\d+)h-(\d+)h/)

  if (closedOnSunday || closedOnMonday || !match) {
    return { isOpen: false, label: 'Fechada agora' }
  }

  const open = parseTimeToMinutes(`${match[1]}:00`)
  const close = parseTimeToMinutes(`${match[2]}:00`)
  const saturdayClose = shop.workingHours.match(/Sáb: \d+h-(\d+)h/)
  const effectiveClose = isSaturday && saturdayClose ? parseTimeToMinutes(`${saturdayClose[1]}:00`) : close
  const isOpen = minutes >= open && minutes < effectiveClose

  return { isOpen, label: isOpen ? 'Aberta agora' : 'Fechada agora' }
}

const getWhatsAppUrl = (shop) => {
  const digits = getPhoneDigits(shop.phone)
  const message = encodeURIComponent(`Olá, vim pelo iBarber e gostaria de agendar um horário na ${shop.name}.`)
  return `https://wa.me/55${digits}?text=${message}`
}

function SplashScreen({ visible }) {
  return (
    <div className={`splash-screen ${visible ? 'is-visible' : ''}`}>
      <img src="/logo.png" alt="iBarber" />
      <span>Encontrando barbearias próximas...</span>
    </div>
  )
}

function BarberMap({ shops, highlightedShop, focusedShop, userLocation, onSelectShop }) {
  const mapNode = useRef(null)
  const map = useRef(null)
  const markers = useRef([])
  const accuracyCircle = useRef(null)

  useEffect(() => {
    if (!mapNode.current || map.current) return

    map.current = L.map(mapNode.current, {
      center: [userLocation.lat, userLocation.lng],
      zoom: 15,
      zoomControl: false,
    })

    L.control.zoom({ position: 'bottomright' }).addTo(map.current)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map.current)

    return () => {
      map.current?.remove()
      map.current = null
    }
  }, [])

  useEffect(() => {
    if (!map.current) return
    map.current.setView([userLocation.lat, userLocation.lng], 15)

    if (accuracyCircle.current) {
      accuracyCircle.current.remove()
      accuracyCircle.current = null
    }

    if (userLocation.accuracy) {
      accuracyCircle.current = L.circle([userLocation.lat, userLocation.lng], {
        radius: userLocation.accuracy,
        color: '#2476ff',
        fillColor: '#2476ff',
        fillOpacity: 0.08,
        opacity: 0.18,
        weight: 1,
      }).addTo(map.current)
    }
  }, [userLocation])

  useEffect(() => {
    if (!map.current) return

    markers.current.forEach((marker) => marker.remove())
    markers.current = []

    const userMarker = L.marker([userLocation.lat, userLocation.lng], {
      icon: L.divIcon({
        className: 'user-location-marker',
        html: '<span></span>',
        iconSize: [22, 22],
      }),
    }).addTo(map.current)

    markers.current.push(userMarker)

    shops.forEach((shop) => {
      const isSelected = highlightedShop?.id === shop.id
      const openStatus = getOpenStatus(shop)
      const marker = L.marker([shop.lat, shop.lng], {
        icon: L.divIcon({
          className: `barber-pin-marker ${isSelected ? 'is-selected' : ''}`,
          html: `<img src="${shop.markerIcon}" alt="" />`,
          iconSize: isSelected ? [58, 68] : [48, 56],
          iconAnchor: isSelected ? [29, 66] : [24, 54],
        }),
      })
        .addTo(map.current)
        .bindPopup(`
          <div class="map-shop-popup">
            <img src="${shop.image}" alt="" />
            <strong>${shop.name}</strong>
            <span>${openStatus.label} · ${shop.rating} ★ · ${shop.distance.toFixed(1)} km</span>
            <button type="button" class="map-popup-action" data-shop-id="${shop.id}">Ver barbearia</button>
          </div>
        `)
        .on('popupopen', (event) => {
          const button = event.popup.getElement()?.querySelector('.map-popup-action')
          button?.addEventListener('click', () => onSelectShop(shop), { once: true })
        })

      markers.current.push(marker)
    })
  }, [shops, highlightedShop, userLocation, onSelectShop])

  useEffect(() => {
    if (!map.current || !focusedShop) return
    map.current.flyTo([focusedShop.lat, focusedShop.lng], 16, {
      animate: true,
      duration: 0.65,
    })
  }, [focusedShop])

  return <div className="map-surface" ref={mapNode} />
}

function App() {
  const [showSplash, setShowSplash] = useState(true)
  const [userLocation, setUserLocation] = useState(fallbackLocation)
  const [locationStatus, setLocationStatus] = useState('Usando localizacao aproximada')
  const [isTracking, setIsTracking] = useState(false)
  const [nearbyCollapsed, setNearbyCollapsed] = useState(false)
  const [isOpeningShop, setIsOpeningShop] = useState(false)
  const [query, setQuery] = useState('')
  const [serviceFilter, setServiceFilter] = useState('Todos')
  const [sortBy, setSortBy] = useState('distance')
  const [selectedShop, setSelectedShop] = useState(null)
  const [selectedService, setSelectedService] = useState(null)
  const [selectedDate, setSelectedDate] = useState('today')
  const [selectedSlot, setSelectedSlot] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('barbershop')
  const [customer, setCustomer] = useState({ name: '', email: '', phone: '' })
  const [checkoutStep, setCheckoutStep] = useState('booking')
  const [paymentDraft, setPaymentDraft] = useState({
    cardName: '',
    cardNumber: '',
    expiry: '',
    cvv: '',
    installments: '1',
  })
  const [reviewDraft, setReviewDraft] = useState({ rating: 0, comment: '' })
  const [bookingStatus, setBookingStatus] = useState('')
  const [favoriteIds, setFavoriteIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('ibarber:favorites')) ?? []
    } catch {
      return []
    }
  })
  const watchId = useRef(null)

  useEffect(() => {
    const timeout = window.setTimeout(() => setShowSplash(false), 2600)
    return () => window.clearTimeout(timeout)
  }, [])

  useEffect(() => {
    localStorage.setItem('ibarber:favorites', JSON.stringify(favoriteIds))
  }, [favoriteIds])

  const updateUserLocation = (position) => {
    setUserLocation({
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      accuracy: Math.round(position.coords.accuracy),
      label: 'Sua localizacao',
    })
    setLocationStatus(`Rastreando voce em tempo real (${Math.round(position.coords.accuracy)}m)`)
  }

  const startTrackingLocation = () => {
    if (!navigator.geolocation) {
      setLocationStatus('Seu navegador nao suporta localizacao')
      return
    }

    setLocationStatus('Buscando sua localizacao...')

    navigator.geolocation.getCurrentPosition(
      updateUserLocation,
      () => {
        setIsTracking(false)
        setLocationStatus('Permita a localizacao no navegador para rastrear onde voce esta')
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
    )

    if (watchId.current !== null) {
      navigator.geolocation.clearWatch(watchId.current)
    }

    watchId.current = navigator.geolocation.watchPosition(
      (position) => {
        setIsTracking(true)
        updateUserLocation(position)
      },
      () => {
        setIsTracking(false)
        setLocationStatus('Nao consegui rastrear sua localizacao agora')
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 12000,
      },
    )
  }

  useEffect(() => {
    startTrackingLocation()

    return () => {
      if (watchId.current !== null) {
        navigator.geolocation.clearWatch(watchId.current)
      }
    }
  }, [])

  const nearbyShops = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()

    return barbershops
      .map((shop) => ({
        ...shop,
        distance: calculateDistance(userLocation.lat, userLocation.lng, shop.lat, shop.lng),
      }))
      .filter((shop) => {
        if (!normalizedQuery) return true
        return `${shop.name} ${shop.address} ${shop.specialties.join(' ')}`
          .toLowerCase()
          .includes(normalizedQuery)
      })
      .filter((shop) => {
        if (serviceFilter === 'Todos') return true
        return shop.services.some((service) => service.name.toLowerCase().includes(serviceFilter.toLowerCase()))
      })
      .sort((a, b) => {
        if (sortBy === 'rating') return b.rating - a.rating
        if (sortBy === 'price') return getLowestPrice(a) - getLowestPrice(b)
        if (sortBy === 'slot') return getFirstSlotValue(a) - getFirstSlotValue(b)
        return a.distance - b.distance
      })
  }, [query, serviceFilter, sortBy, userLocation])

  const activeShop = selectedShop ?? nearbyShops[0]
  const canConfirm = activeShop && selectedService && selectedSlot && customer.name && customer.email && customer.phone
  const selectedDateLabel = dateOptions.find((date) => date.value === selectedDate)?.label ?? 'Hoje'

  const toggleFavorite = (shopId) => {
    setFavoriteIds((current) =>
      current.includes(shopId) ? current.filter((id) => id !== shopId) : [...current, shopId],
    )
  }

  const handleSelectShop = (shop) => {
    setIsOpeningShop(true)
    setSelectedService(null)
    setSelectedDate('today')
    setSelectedSlot('')
    setCheckoutStep('booking')
    setBookingStatus('')
    window.setTimeout(() => {
      setSelectedShop(shop)
      setIsOpeningShop(false)
    }, 360)
  }

  const handleUseLocation = () => {
    startTrackingLocation()
  }

  const handleConfirmBooking = async () => {
    if (!canConfirm) return
    setBookingStatus('confirming')

    try {
      const response = await fetch(bookingsApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: customer.name,
          email: customer.email,
          phone: customer.phone,
          barbershopId: activeShop.id,
          barbershopName: activeShop.name,
          service: selectedService.name,
          price: selectedService.price,
          slot: selectedSlot,
          date: selectedDateLabel,
          paymentMethod,
          paymentDraft,
        }),
      })

      if (!response.ok) throw new Error('Nao foi possivel confirmar')
      setBookingStatus('confirmed')
    } catch {
      setBookingStatus('error')
    }
  }

  const handleCheckoutAction = () => {
    if (!canConfirm) return
    if (paymentMethod === 'card' && checkoutStep !== 'payment') {
      setCheckoutStep('payment')
      return
    }
    handleConfirmBooking()
  }

  const handleFinishService = () => {
    setCheckoutStep('review')
  }

  if (selectedShop) {
    const openStatus = getOpenStatus(selectedShop)
    const selectedShopIsFavorite = favoriteIds.includes(selectedShop.id)

    return (
      <main className="barbershop-page">
        <SplashScreen visible={showSplash} />
        {bookingStatus === 'confirmed' && (
          <div className="success-modal-backdrop">
            <div className="success-modal">
              <div className="success-icon">
                <Check size={28} />
              </div>
              <span>Agendamento confirmado</span>
              <h2>{selectedShop.name}</h2>
              <p>
                {selectedService?.name} em {selectedDateLabel}, às {selectedSlot}. Pagamento:{' '}
                {paymentMethod === 'card' ? 'pagar agora' : 'pagar na barbearia'}.
              </p>
              <button type="button" onClick={() => setSelectedShop(null)}>
                Voltar ao mapa
              </button>
            </div>
          </div>
        )}
        <section className="barbershop-hero" style={{ backgroundImage: `linear-gradient(90deg, rgba(16, 24, 22, 0.82), rgba(16, 24, 22, 0.38)), url(${selectedShop.image})` }}>
          <button className="hero-back-button" type="button" onClick={() => setSelectedShop(null)}>
            <ArrowLeft size={19} />
            Voltar para o mapa
          </button>

          <button
            className={`hero-favorite-button ${selectedShopIsFavorite ? 'is-favorite' : ''}`}
            type="button"
            onClick={() => toggleFavorite(selectedShop.id)}
            aria-label={selectedShopIsFavorite ? 'Remover dos favoritos' : 'Favoritar barbearia'}
          >
            <Heart size={20} fill={selectedShopIsFavorite ? 'currentColor' : 'none'} />
          </button>

          <div className="barbershop-hero-content">
            <span>{selectedShop.specialties[0]}</span>
            <h1>{selectedShop.name}</h1>
            <p>{selectedShop.description}</p>
            <div className="hero-meta">
              <span className={openStatus.isOpen ? 'is-open' : 'is-closed'}>{openStatus.label}</span>
              <strong>
                <Star size={17} fill="currentColor" />
                {selectedShop.rating}
              </strong>
              <span>{selectedShop.distance.toFixed(1)} km de você</span>
            </div>
          </div>
        </section>

        <section className="barbershop-content">
          <aside className="info-panel">
            <div className="info-card">
              <MapPin size={20} />
              <div>
                <span>Endereço</span>
                <strong>{selectedShop.address}</strong>
              </div>
            </div>
            <div className="info-card">
              <Store size={20} />
              <div>
                <span>Contato</span>
                <strong>{selectedShop.phone}</strong>
              </div>
            </div>
            <a className="whatsapp-button" href={getWhatsAppUrl(selectedShop)} target="_blank" rel="noreferrer">
              <MessageCircle size={19} />
              Chamar no WhatsApp
            </a>
            <div className="info-card">
              <CalendarClock size={20} />
              <div>
                <span>Funcionamento</span>
                <strong>{selectedShop.workingHours}</strong>
              </div>
            </div>

            <div className="page-specialties">
              {selectedShop.specialties.map((specialty) => (
                <span key={specialty}>{specialty}</span>
              ))}
            </div>

            <div className="appointment-summary">
              <span>Resumo</span>
              <strong>{selectedService?.name ?? 'Escolha um serviço'}</strong>
              <p>{selectedSlot ? `${selectedDateLabel} às ${selectedSlot}` : 'Depois escolha data e horário.'}</p>
              <b>{selectedService ? formatCurrency(selectedService.price) : formatCurrency(0)}</b>
            </div>
          </aside>

          <section className="booking-flow">
            <div className="page-section-heading">
              <span>Agendamento</span>
              <h2>Escolha serviço, horário e pagamento</h2>
            </div>

            <section className="step-block">
              <h3>Serviços oferecidos</h3>
              <div className="service-list">
                {selectedShop.services.map((service) => (
                  <button
                    className={`service-row ${selectedService?.name === service.name ? 'is-selected' : ''}`}
                    key={service.name}
                    type="button"
                    onClick={() => {
                      setSelectedService(service)
                      setSelectedSlot('')
                      setCheckoutStep('booking')
                      setBookingStatus('')
                    }}
                  >
                    <span>
                      <strong>{service.name}</strong>
                      <small>{service.duration} min</small>
                    </span>
                    <b>{formatCurrency(service.price)}</b>
                  </button>
                ))}
              </div>
            </section>

            <section className="step-block">
              <h3>Data</h3>
              <div className="date-grid">
                {dateOptions.map((date) => (
                  <button
                    className={selectedDate === date.value ? 'is-selected' : ''}
                    key={date.value}
                    type="button"
                    onClick={() => {
                      setSelectedDate(date.value)
                      setSelectedSlot('')
                      setCheckoutStep('booking')
                      setBookingStatus('')
                    }}
                  >
                    {date.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="step-block">
              <h3>Horários disponíveis</h3>
              <div className="slot-grid">
                {getSlotsForDate(selectedShop, selectedDate).map((slot) => (
                  <button
                    className={selectedSlot === slot ? 'is-selected' : ''}
                    disabled={!selectedService}
                    key={slot}
                    type="button"
                    onClick={() => setSelectedSlot(slot)}
                  >
                    <CalendarClock size={15} />
                    {slot}
                  </button>
                ))}
              </div>
            </section>

            <section className="step-block">
              <h3>Pagamento</h3>
              <div className="payment-grid">
                <button
                  className={paymentMethod === 'card' ? 'is-selected' : ''}
                  type="button"
                  onClick={() => {
                    setPaymentMethod('card')
                    setCheckoutStep('booking')
                  }}
                >
                  <CreditCard size={18} />
                  Pagar agora
                </button>
                <button
                  className={paymentMethod === 'barbershop' ? 'is-selected' : ''}
                  type="button"
                  onClick={() => {
                    setPaymentMethod('barbershop')
                    setCheckoutStep('booking')
                  }}
                >
                  <Wallet size={18} />
                  Pagar na barbearia
                </button>
              </div>
            </section>

            <section className="customer-form">
              <input
                value={customer.name}
                onChange={(event) => setCustomer((current) => ({ ...current, name: event.target.value }))}
                placeholder="Seu nome"
              />
              <input
                value={customer.phone}
                onChange={(event) => setCustomer((current) => ({ ...current, phone: formatPhone(event.target.value) }))}
                placeholder="Seu telefone"
                type="tel"
              />
              <input
                value={customer.email}
                onChange={(event) => setCustomer((current) => ({ ...current, email: event.target.value }))}
                placeholder="Seu email"
                type="email"
              />
            </section>

            {paymentMethod === 'card' && checkoutStep === 'payment' && (
              <section className="payment-editor">
                <div className="page-section-heading">
                  <span>Pagamento</span>
                  <h2>Dados do cartão</h2>
                </div>
                <input
                  value={paymentDraft.cardName}
                  onChange={(event) => setPaymentDraft((current) => ({ ...current, cardName: event.target.value }))}
                  placeholder="Nome impresso no cartão"
                />
                <input
                  value={paymentDraft.cardNumber}
                  onChange={(event) => setPaymentDraft((current) => ({ ...current, cardNumber: event.target.value }))}
                  placeholder="Número do cartão"
                  inputMode="numeric"
                />
                <div className="payment-inline-fields">
                  <input
                    value={paymentDraft.expiry}
                    onChange={(event) => setPaymentDraft((current) => ({ ...current, expiry: event.target.value }))}
                    placeholder="Validade"
                  />
                  <input
                    value={paymentDraft.cvv}
                    onChange={(event) => setPaymentDraft((current) => ({ ...current, cvv: event.target.value }))}
                    placeholder="CVV"
                    inputMode="numeric"
                  />
                  <select
                    value={paymentDraft.installments}
                    onChange={(event) => setPaymentDraft((current) => ({ ...current, installments: event.target.value }))}
                  >
                    <option value="1">1x sem juros</option>
                    <option value="2">2x</option>
                    <option value="3">3x</option>
                  </select>
                </div>
              </section>
            )}

            {checkoutStep === 'review' && (
              <section className="review-screen">
                <div className="page-section-heading">
                  <span>Pós-atendimento</span>
                  <h2>Avalie o trabalho realizado</h2>
                </div>
                <div className="star-rating" aria-label="Avaliação de 1 a 5 estrelas">
                  {[1, 2, 3, 4, 5].map((rating) => (
                    <button
                      className={reviewDraft.rating >= rating ? 'is-selected' : ''}
                      key={rating}
                      type="button"
                      onClick={() => setReviewDraft((current) => ({ ...current, rating }))}
                      aria-label={`${rating} estrela${rating > 1 ? 's' : ''}`}
                    >
                      <Star size={30} fill="currentColor" />
                    </button>
                  ))}
                </div>
                <textarea
                  value={reviewDraft.comment}
                  onChange={(event) => setReviewDraft((current) => ({ ...current, comment: event.target.value }))}
                  placeholder="Conte como foi o atendimento, corte, pontualidade e ambiente."
                />
                <button className="review-submit" type="button" disabled={!reviewDraft.rating}>
                  Enviar avaliação
                </button>
              </section>
            )}

            <footer className="checkout-bar page-checkout">
              <div>
                <span>Total</span>
                <strong>{selectedService ? formatCurrency(selectedService.price) : 'Escolha um serviço'}</strong>
              </div>
              <button type="button" disabled={!canConfirm || bookingStatus === 'confirming'} onClick={handleCheckoutAction}>
                {bookingStatus === 'confirmed' ? <Check size={18} /> : null}
                {bookingStatus === 'confirming'
                  ? 'Confirmando...'
                  : bookingStatus === 'confirmed'
                    ? 'Agendado'
                    : paymentMethod === 'card' && checkoutStep !== 'payment'
                      ? 'Ir para pagamento'
                      : 'Confirmar agendamento'}
              </button>
            </footer>

            {bookingStatus === 'confirmed' && checkoutStep !== 'review' && (
              <button className="finish-service-button" type="button" onClick={handleFinishService}>
                Simular serviço realizado
              </button>
            )}

            {bookingStatus === 'error' && <p className="status-message error">Não consegui confirmar. Tente novamente.</p>}
            {bookingStatus === 'confirmed' && (
              <p className="status-message success">
                Horário reservado em {selectedShop.name} às {selectedSlot}.
              </p>
            )}
          </section>
        </section>
      </main>
    )
  }

  return (
    <main className={`app-shell ${nearbyCollapsed ? 'nearby-is-collapsed' : ''}`}>
      <SplashScreen visible={showSplash} />
      <div className={`route-transition ${isOpeningShop ? 'is-active' : ''}`}>
        <img src="/favicon.png" alt="" />
      </div>
      <section className="map-panel">
        <BarberMap
          shops={nearbyShops}
          highlightedShop={activeShop}
          focusedShop={selectedShop}
          userLocation={userLocation}
          onSelectShop={handleSelectShop}
        />

        <div className="top-bar">
          <div className="brand-lockup">
            <img className="brand-logo" src="/logo.png" alt="iBarber" />
            <div>
              <span>{locationStatus}</span>
            </div>
          </div>

          <button
            className={`icon-button ${isTracking ? 'is-tracking' : ''}`}
            type="button"
            onClick={handleUseLocation}
            aria-label="Rastrear minha localizacao"
          >
            <LocateFixed size={20} />
          </button>
        </div>

        <div className={`tracking-pill ${isTracking ? 'is-on' : ''}`}>
          <span></span>
          {isTracking ? 'GPS ativo' : 'GPS aguardando permissao'}
        </div>

        <div className="search-bar">
          <Search size={18} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar barbearia, bairro ou estilo"
          />
        </div>

        <div className="map-filter-bar">
          {serviceFilters.map((filter) => (
            <button
              className={serviceFilter === filter ? 'is-selected' : ''}
              key={filter}
              type="button"
              onClick={() => setServiceFilter(filter)}
            >
              {filter}
            </button>
          ))}
        </div>
      </section>

      {nearbyCollapsed && (
        <button
          className="floating-nearby-toggle"
          type="button"
          onClick={() => setNearbyCollapsed(false)}
          aria-label="Mostrar barbearias próximas"
          title="Mostrar próximas"
        >
          <PanelRightOpen size={20} />
        </button>
      )}

      {!nearbyCollapsed && (
      <aside className="booking-panel">
        <div className="nearby-header">
          <div>
            <span>Mais próximas</span>
            <h1>Barbearias perto de você</h1>
          </div>
          <div className="nearby-actions">
            <strong>{nearbyShops.length}</strong>
            <button
              className="collapse-nearby-button"
              type="button"
              onClick={() => setNearbyCollapsed(true)}
              aria-label="Minimizar barbearias próximas"
              title="Minimizar próximas"
            >
              <PanelRightClose size={18} />
            </button>
          </div>
        </div>

        <div className="sort-row">
          <span>Ordenar</span>
          <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
            {sortOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="shop-list">
          {nearbyShops.map((shop) => {
            const openStatus = getOpenStatus(shop)
            const isFavorite = favoriteIds.includes(shop.id)

            return (
              <button
                className={`shop-card ${activeShop?.id === shop.id ? 'is-active' : ''}`}
                key={shop.id}
                type="button"
                onClick={() => handleSelectShop(shop)}
              >
                <div
                  className="shop-photo"
                  style={{ backgroundImage: `linear-gradient(135deg, rgba(16, 24, 22, 0.24), rgba(16, 24, 22, 0.56)), url(${shop.image})` }}
                >
                  <Store size={22} />
                </div>
                <div>
                  <div className="shop-title-row">
                    <strong>{shop.name}</strong>
                    <span>
                      <Star size={14} fill="currentColor" /> {shop.rating}
                    </span>
                  </div>
                  <p>{shop.description}</p>
                  <small>
                    <MapPin size={13} /> {shop.distance.toFixed(1)} km - {shop.workingHours}
                  </small>
                  <div className="shop-card-footer">
                    <span className={openStatus.isOpen ? 'is-open' : 'is-closed'}>{openStatus.label}</span>
                    <span className={isFavorite ? 'is-favorite' : ''}>
                      <Heart size={13} fill={isFavorite ? 'currentColor' : 'none'} />
                      {isFavorite ? 'Favorita' : 'Favoritar'}
                    </span>
                  </div>
                </div>
              </button>
            )
          })}
        </div>

        {selectedShop && activeShop && (
          <div className="detail-sheet">
            <div className="detail-heading">
              <div>
                <span>{activeShop.address}</span>
                <h2>{activeShop.name}</h2>
              </div>
              <strong>
                <Star size={16} fill="currentColor" />
                {activeShop.rating}
              </strong>
            </div>

            <div
              className="detail-photo"
              style={{ backgroundImage: `linear-gradient(90deg, rgba(16, 24, 22, 0.2), rgba(16, 24, 22, 0.58)), url(${activeShop.image})` }}
            />

            <div className="specialties">
              {activeShop.specialties.map((specialty) => (
                <span key={specialty}>{specialty}</span>
              ))}
            </div>

            <section className="step-block">
              <h3>Servicos</h3>
              <div className="service-list">
                {activeShop.services.map((service) => (
                  <button
                    className={`service-row ${selectedService?.name === service.name ? 'is-selected' : ''}`}
                    key={service.name}
                    type="button"
                    onClick={() => {
                      setSelectedService(service)
                      setSelectedSlot('')
                      setBookingStatus('')
                    }}
                  >
                    <span>
                      <strong>{service.name}</strong>
                      <small>{service.duration} min</small>
                    </span>
                    <b>{formatCurrency(service.price)}</b>
                  </button>
                ))}
              </div>
            </section>

            <section className="step-block">
              <h3>Horarios disponiveis</h3>
              <div className="slot-grid">
                {activeShop.availableSlots.map((slot) => (
                  <button
                    className={selectedSlot === slot ? 'is-selected' : ''}
                    disabled={!selectedService}
                    key={slot}
                    type="button"
                    onClick={() => setSelectedSlot(slot)}
                  >
                    <CalendarClock size={15} />
                    {slot}
                  </button>
                ))}
              </div>
            </section>

            <section className="step-block">
              <h3>Pagamento</h3>
              <div className="payment-grid">
                <button
                  className={paymentMethod === 'card' ? 'is-selected' : ''}
                  type="button"
                  onClick={() => setPaymentMethod('card')}
                >
                  <CreditCard size={18} />
                  Pagar agora
                </button>
                <button
                  className={paymentMethod === 'barbershop' ? 'is-selected' : ''}
                  type="button"
                  onClick={() => setPaymentMethod('barbershop')}
                >
                  <Wallet size={18} />
                  Pagar na barbearia
                </button>
              </div>
            </section>

            <section className="customer-form">
              <input
                value={customer.name}
                onChange={(event) => setCustomer((current) => ({ ...current, name: event.target.value }))}
                placeholder="Seu nome"
              />
              <input
                value={customer.phone}
                onChange={(event) => setCustomer((current) => ({ ...current, phone: formatPhone(event.target.value) }))}
                placeholder="Seu telefone"
                type="tel"
              />
              <input
                value={customer.email}
                onChange={(event) => setCustomer((current) => ({ ...current, email: event.target.value }))}
                placeholder="Seu email"
                type="email"
              />
            </section>

            <footer className="checkout-bar">
              <div>
                <span>Total</span>
                <strong>{selectedService ? formatCurrency(selectedService.price) : 'Escolha um servico'}</strong>
              </div>
              <button type="button" disabled={!canConfirm || bookingStatus === 'confirming'} onClick={handleConfirmBooking}>
                {bookingStatus === 'confirmed' ? <Check size={18} /> : null}
                {bookingStatus === 'confirming'
                  ? 'Confirmando...'
                  : bookingStatus === 'confirmed'
                    ? 'Agendado'
                    : 'Confirmar'}
              </button>
            </footer>

            {bookingStatus === 'error' && <p className="status-message error">Nao consegui confirmar. Tente novamente.</p>}
            {bookingStatus === 'confirmed' && (
              <p className="status-message success">
                Horario reservado em {activeShop.name} as {selectedSlot}.
              </p>
            )}
          </div>
        )}
      </aside>
      )}
    </main>
  )
}

export default App
