import React, { useEffect, useState } from 'react';
import './App.css';

export default function App() {
  const [listings, setListings] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [guests, setGuests] = useState(2);
  const [currency, setCurrency] = useState('USD');
  const [estimate, setEstimate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [calculating, setCalculating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadListings() {
      try {
        const response = await fetch('/api/listings');

        if (!response.ok) {
          throw new Error('Failed to retrieve listings');
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
          throw new Error('Invalid listings response');
        }

        setListings(data);

        if (data.length > 0) {
          setSelectedId(data[0].id);
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadListings();
  }, []);

  const selected = listings.find(
    listing => listing.id === selectedId
  );

  const formatMoney = value =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: estimate?.currency || 'USD'
    }).format(value);

  async function calculateTrip(event) {
    event.preventDefault();
    setCalculating(true);
    setError('');
    setEstimate(null);

    try {
      const params = new URLSearchParams({
        listingId: selectedId,
        checkIn,
        checkOut,
        guests: String(guests),
        currency
      });

      const response = await fetch(`/api/estimate?${params}`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Calculation failed');
      }

      setEstimate(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setCalculating(false);
    }
  }

  return (
    <div className="app">
      <header className="site-header">
        <div className="brand">TCE <span>Airbnb</span></div>
        <div>Trip Cost Estimator</div>
      </header>

      <main className="container">
        <section className="hero">
          <p className="eyebrow">PLAN YOUR TRIP</p>
          <h1>Find out how much your trip could cost.</h1>
          <p>
            Compare accommodation, food, transportation,
            and other estimated travel expenses.
          </p>
        </section>

        <div className="layout">
          <section className="card">
            <h2>Trip details</h2>

            {loading && <p>Loading listings...</p>}

            {!loading && listings.length === 0 && (
              <p>No listings found in the database.</p>
            )}

            <form onSubmit={calculateTrip}>
              <label htmlFor="property">Select a property</label>
              <select
                id="property"
                value={selectedId}
                onChange={e => {
                  setSelectedId(e.target.value);
                  setEstimate(null);
                }}
                required
              >
                {listings.map(listing => (
                  <option key={listing.id} value={listing.id}>
                    {listing.name} — {listing.location}
                  </option>
                ))}
              </select>

              {selected && (
                <div className="property-summary">
                  <strong>{selected.name}</strong>
                  <span>
                    {selected.location} · ${selected.nightlyRate}/night
                  </span>
                  <span>Up to {selected.maxGuests} guests</span>
                </div>
              )}

              <div className="form-row">
                <div>
                  <label htmlFor="checkin">Check-in</label>
                  <input
                    id="checkin"
                    type="date"
                    value={checkIn}
                    onChange={e => setCheckIn(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label htmlFor="checkout">Check-out</label>
                  <input
                    id="checkout"
                    type="date"
                    value={checkOut}
                    onChange={e => setCheckOut(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-row">
                <div>
                  <label htmlFor="guests">Guests</label>
                  <input
                    id="guests"
                    type="number"
                    min="1"
                    max={selected?.maxGuests || 4}
                    value={guests}
                    onChange={e => setGuests(Number(e.target.value))}
                    required
                  />
                </div>

                <div>
                  <label htmlFor="currency">Currency</label>
                  <select
                    id="currency"
                    value={currency}
                    onChange={e => setCurrency(e.target.value)}
                  >
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                    <option value="CAD">CAD</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={calculating || !selectedId}
              >
                {calculating ? 'Calculating...' : 'Calculate Trip Cost'}
              </button>
            </form>

            {error && <p className="error" role="alert">{error}</p>}
          </section>

          <section className="card">
            <h2>Your estimated cost</h2>

            {!estimate ? (
              <div className="empty">
                <h3>Ready to plan?</h3>
                <p>
                  Enter your trip details to see your estimated
                  total and cost breakdown.
                </p>
              </div>
            ) : (
              <>
                <div className="total">
                  <span>Estimated total</span>
                  <strong>{formatMoney(estimate.total)}</strong>
                  <small>
                    {estimate.nights} nights · {estimate.guests} guests
                  </small>
                </div>

                <h3>Cost breakdown</h3>

                {Object.entries(estimate.breakdown).map(
                  ([name, value]) => (
                    <div className="cost-row" key={name}>
                      <span>
                        {name.charAt(0).toUpperCase() + name.slice(1)}
                      </span>
                      <strong>{formatMoney(value)}</strong>
                    </div>
                  )
                )}

                <div className="per-person">
                  <span>Cost per guest</span>
                  <strong>{formatMoney(estimate.perGuest)}</strong>
                </div>

                <p className="note">{estimate.disclaimer}</p>

                <a
                  href={
                    '/api/estimate?' +
                    new URLSearchParams({
                      listingId: selectedId,
                      checkIn,
                      checkOut,
                      guests: String(guests),
                      currency
                    })
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  View raw JSON response
                </a>
              </>
            )}
          </section>
        </div>

        <footer>
          TCE Airbnb · Sample estimates
        </footer>
      </main>
    </div>
  );
}