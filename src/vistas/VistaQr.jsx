import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { NOMBRE_JUEGO, PieEquipo } from '../componentes/Marca.jsx'

// URL del modo mesa a partir de donde está abierta la página (sirve en local y publicada).
export function urlMesa() {
  return window.location.origin + window.location.pathname + '#/mesa'
}

// Página para dejar abierta en un portátil (incluso en pantalla completa): solo el QR.
export default function VistaQr() {
  const [svg, setSvg] = useState(null)
  const [error, setError] = useState('')
  const url = urlMesa()

  useEffect(() => {
    // SVG: se ve nítido a cualquier tamaño. El margen blanco lo da el recuadro (zona de silencio).
    QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'H', color: { dark: '#000000', light: '#ffffff' } })
      .then((texto) => setSvg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(texto)))
      .catch(() => setError('No se pudo generar el QR.'))
  }, [url])

  return (
    <main className="pagina-qr">
      <header className="qr-marca">
        <h1 className="titulo-juego">{NOMBRE_JUEGO}</h1>
        <p className="subtitulo-juego">
          Gestión de Proyectos según <span className="sin-corte">PMBOK® 6ª edición</span>
        </p>
      </header>
      <div className="qr-recuadro" data-prueba="qr-recuadro">
        {svg ? (
          <img src={svg} alt={'Código QR para jugar: ' + url} data-prueba="qr" data-url={url} />
        ) : (
          <p className="qr-cargando">{error || 'Generando QR…'}</p>
        )}
      </div>
      <p className="qr-instruccion">Escanea con tu celular para jugar</p>
      <PieEquipo />
    </main>
  )
}
