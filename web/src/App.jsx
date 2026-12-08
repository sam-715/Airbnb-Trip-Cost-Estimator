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
  const [destinations, setDestinations] = useState([]);
  const [city, setCity] = useState('');

  
useEffect(() => {
  async function loadDestinations() {
    try {
      const response = await fetch('/api/destinations');
      const data = await response.json();

      if (!response.ok) {
        throw new Error('Unable to load destinations');
      }

      setDestinations(data);

      if (data.length > 0) {
        setCity(data[0].location);
      } else {
        setLoading(false);
      }

    } catch (error) {
      setError(error.message);
      setLoading(false);
    }
  }

  loadDestinations();
}, []);

useEffect(() => {
  if (!city) return;

  const controller = new AbortController();

  async function loadListings() {
    setLoading(true);
    setError('');
    setEstimate(null);
    setListings([]);
    setSelectedId('');

    try {
      const params = new URLSearchParams({
        city,
        guests: String(guests)
      });

      const response = await fetch(
        `/api/listings?${params}`,
        { signal: controller.signal }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Unable to load listings');
      }

      if (!controller.signal.aborted) {
        setListings(data);
        setSelectedId(data[0]?.id || '');
      }

    } catch (error) {
      if (!controller.signal.aborted) {
        setError(error.message);
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }

  loadListings();

  return () => controller.abort();

}, [city, guests]);


  const selected = listings.find(
    listing => listing.id === selectedId
  );

  // True when the backend is serving fictional demo listings rather than
  // Inside Airbnb snapshots. Used to keep source labels accurate.
  const usingDemoData =
    listings.length > 0 &&
    listings.every(listing => listing.source === 'Demo Data');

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
              <label htmlFor="city">Destination</label>
              <select
                id="city"
                value={city}
                onChange={e => {
                  setCity(e.target.value);
                  setEstimate(null);
                }}
                required
              >
                {destinations.map(destination => (
                  <option
                    key={destination.location}
                    value={destination.location}
                  >
                    {destination.location} ({destination.total} listings)
                  </option>
                ))}
              </select>

              <p className="listing-count">
                {listings.length} matching properties
              </p>         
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
                    {listing.name} — ${listing.nightlyRate.toFixed(2)}/night
                  </option>
                ))}
              </select>

              
            {selected && (
              <div className="property-summary">

                <span className="source-badge">
                  {selected.source === 'Inside Airbnb'
                    ? 'Inside Airbnb listing snapshot'
                    : 'Demo data — fictional listing'}
                </span>

                <h3>{selected.name}</h3>

                <span>{selected.location}</span>

                <div className="property-price">
                  ${selected.nightlyRate.toFixed(2)}
                  <small> / night</small>
                </div>

                <span>Accommodates up to {selected.maxGuests} guests</span>

                <div className="property-fees">
                  <span>
                    Estimated cleaning fee:
                    ${selected.cleaningFee.toFixed(2)}
                  </span>

                  <span>
                    Estimated service fee:
                    ${selected.serviceFee.toFixed(2)}
                  </span>

                  <span>
                    Estimated tax: {(selected.taxRate * 100).toFixed(1)}%
                  </span>
                </div>

                {selected.listingUrl && (
                  <a
                    href={selected.listingUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View original Airbnb listing ↗
                  </a>
                )}

                <small>
                  Source: {selected.source}
                </small>

                <small>
                  Data collected: {selected.dataCollected || 'Unknown'}
                </small>

                <small>
                  Snapshot pricing. Availability is not confirmed.
                </small>

              </div>
            )}


              <div className="form-row">
                <div>
                  <label htmlFor="checkin">Check-in</label>
                  <input
                    id="checkin"
                    type="date"
                    value={checkIn}
                    onChange={e => {
                      setCheckIn(e.target.value);
                      setEstimate(null);
                    }}
                    required
                  />
                </div>

                <div>
                  <label htmlFor="checkout">Check-out</label>
                  <input
                    id="checkout"
                    type="date"
                    value={checkOut}
                    onChange={e => {
                      setCheckOut(e.target.value);
                      setEstimate(null);
                    }}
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
                    onChange={e => {
                      setCurrency(e.target.value);
                      setEstimate(null);
                    }}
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
                disabled={calculating || loading || !selectedId}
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


                {estimate.travelCosts && (
                  <div className="travel-sources">

                    <h3>How we estimate travel expenses</h3>

                    <div className="travel-source-item">
                      <strong>Food</strong>

                      <p>
                        ${estimate.travelCosts.foodPerDayUSD.toFixed(2)}
                        {' USD per guest per full day'}
                      </p>

                      <small>
                        GSA FY 2027 meal budgeting benchmark.
                        Arrival and departure days use 75% of
                        the daily meal budget.
                      </small>

                      {!estimate.travelCosts.food.verified && (
                        <small>Provisional rate</small>
                      )}

                      <a
                        href={estimate.travelCosts.food.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        View food cost source ↗
                      </a>
                    </div>

                    <div className="travel-source-item">
                      <strong>Transportation</strong>

                      <p>
                        ${estimate.travelCosts.transportationPerDayUSD.toFixed(2)}
                        {' USD per guest per day'}
                      </p>

                      <small>
                        {estimate.travelCosts.transportation.provider}
                        {' — '}
                        {estimate.travelCosts.transportation.type}
                      </small>

                      <small>
                        Based on {estimate.travelDays} travel days.
                        Airport transfers, taxis and rideshares excluded.
                      </small>

                      {!estimate.travelCosts.transportation.verified && (
                        <small>Provisional fare</small>
                      )}

                      <a
                        href={estimate.travelCosts.transportation.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        View transportation fare source ↗
                      </a>
                    </div>

                  </div>
                )}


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
          {usingDemoData ? (
            <>
              TCE Airbnb · Showing fictional demo data for local
              demonstration · Production listing data is provided by{' '}
              <a
                href="https://insideairbnb.com/get-the-data/"
                target="_blank"
                rel="noreferrer"
              >
                Inside Airbnb
              </a>
              {' '}· CC BY 4.0
            </>
          ) : (
            <>
              TCE Airbnb ·{' '}
              <a
                href="https://insideairbnb.com/get-the-data/"
                target="_blank"
                rel="noreferrer"
              >
                Listing data provided by Inside Airbnb
              </a>
              {' '}· CC BY 4.0
            </>
          )}
        </footer>
      </main>
    </div>
  );
}