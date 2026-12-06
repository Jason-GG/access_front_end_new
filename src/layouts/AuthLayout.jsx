import { Link, Outlet } from 'react-router-dom'
import blueFoxMark from '../assets/blue-fox-mark.svg'
import knightMark from '../assets/knight-mark.svg'
import { ROUTES } from '../utils/constants'
import styles from './AuthLayout.module.css'

export function AuthLayout() {
  return (
    <div className={styles.page}>
      <Link to={ROUTES.home} className={styles.brand} aria-label="Achess home">
        <img src={knightMark} className={styles.mark} alt="Achess Red-eared Fox" />
        <span className={styles.brandName}>Achess</span>
        <img src={blueFoxMark} className={styles.mark} alt="Achess Blue-eared Fox" />
      </Link>
      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  )
}
