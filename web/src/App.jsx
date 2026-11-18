
import React, { useEffect, useState } from 'react';

export default function App() {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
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
      } catch (err) {
        console.error(err);
        setError('Error loading listings.');
      } finally {
        setLoading(false);
      }
    }

    loadListings();
  }, []);

  return (
    <main>
      <h1>Airbnb Trip Cost Estimator</h1>
      <p>Available Airbnb listings from our database:</p>

      {loading && <p>Loading listings...</p>}
      {error && <p>{error}</p>}

      {!loading && !error && listings.length === 0 && (
        <p>No listings found.</p>
      )}

      {!loading && !error && listings.map((listing, index) => (
        <div className="listing" key={listing._id || index}>
          <h3>{listing.name || 'Airbnb Listing'}</h3>
          <p>
  Location: {listing.location || 'N/A'} |
  Nightly Rate: ${listing.nightlyRate ?? 'N/A'}
         </p>
        </div>
      ))}
    </main>
  );
}
