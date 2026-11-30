// Genera qr-mesa.png con la URL pública del modo mesa, en tamaño grande para imprimir.
// Uso:  npm run generar-qr -- https://<usuario>.github.io/<repo>/#/mesa
import QRCode from 'qrcode'

const url = process.argv[2]
if (!url || !/^https?:\/\/.+#\/mesa$/.test(url)) {
  console.error('Pasa la URL completa del modo mesa, terminada en #/mesa.')
  console.error('Ejemplo: npm run generar-qr -- https://usuario.github.io/quien-quiere-aprobar/#/mesa')
  process.exit(1)
}

// 1600 px con corrección de errores alta: se puede imprimir en media carta y leer desde lejos
await QRCode.toFile('qr-mesa.png', url, { width: 1600, margin: 4, errorCorrectionLevel: 'H' })
console.log('Listo: qr-mesa.png →', url)
