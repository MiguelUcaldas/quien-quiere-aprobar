import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { guardarSesion, leerSesion, llamar } from '../conexion.js'
import Aviso from '../componentes/Aviso.jsx'

export default function Ingreso() {
  const navegar = useNavigate()
  const [clave, setClave] = useState('')
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(false)

  const sesion = leerSesion()
  if (sesion) {
    return <Navigate to={sesion.rol === 'admin' ? '/admin' : '/equipo'} replace />
  }

  async function entrar(evento) {
    evento.preventDefault()
    setError('')
    setCargando(true)
    try {
      const datos = await llamar('iniciar_sesion', { p_clave: clave })
      guardarSesion(datos)
      navegar(datos.rol === 'admin' ? '/admin' : '/equipo', { replace: true })
    } catch (e) {
      setError(e.message)
    } finally {
      setCargando(false)
    }
  }

  return (
    <main className="pagina-ingreso">
      <div className="tarjeta-ingreso">
        <h1 className="titulo-juego">
          ¿Quién quiere aprobar?
          <span>Edición PMBOK</span>
        </h1>
        <form onSubmit={entrar}>
          <label htmlFor="clave">Clave</label>
          <input
            id="clave"
            type="password"
            autoComplete="off"
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            autoFocus
          />
          <button type="submit" className="boton primario" disabled={cargando || clave.trim() === ''}>
            {cargando ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
        <Aviso mensaje={error} alCerrar={() => setError('')} />
        <p className="pie-ingreso">
          <Link to="/pantalla">Abrir la pantalla general</Link>
        </p>
      </div>
    </main>
  )
}
