import { Link } from 'react-router-dom'
import { STATE_BADGE, formatDate, formatPrice } from '../format'

export default function ListingCard({ item }) {
  return (
    <Link to={`/listings/${item.id_listing}`} className="card">
      <div className="card-photo">
        <span>Нет фото</span>
        {item.photo && (
          <img
            src={item.photo}
            alt={item.part_name}
            loading="lazy"
            onError={(e) => { e.currentTarget.style.display = 'none' }}
          />
        )}
      </div>

      <div className="card-body">
        <div className="card-price">{formatPrice(item.price)}</div>
        <div className="card-title">{item.part_name}</div>
        <div className="card-meta">Артикул: {item.article}</div>
        {item.manufacturers.length > 0 && (
          <div className="card-meta">{item.manufacturers.join(', ')}</div>
        )}

        <div className="tags">
          <span className={`badge ${STATE_BADGE[item.state] || ''}`}>{item.state}</span>
          <span className="badge">{item.type_name}</span>
          {item.count === 0 && <span className="badge badge-gray">Нет в наличии</span>}
        </div>

        <div className="card-meta">
          {item.seller_name} · {formatDate(item.date)}
        </div>
      </div>
    </Link>
  )
}
