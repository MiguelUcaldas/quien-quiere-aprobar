// Mensaje de error o de éxito.
export default function Aviso({ mensaje, tipo = 'error', alCerrar }) {
  if (!mensaje) return null
  return (
    <div className={`aviso ${tipo}`} role="alert">
      <span>{mensaje}</span>
      {alCerrar && (
        <button type="button" className="aviso-cerrar" onClick={alCerrar} aria-label="Cerrar">
          ×
        </button>
      )}
    </div>
  )
}
