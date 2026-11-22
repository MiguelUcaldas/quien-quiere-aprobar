function Corazon({ lleno }) {
  return (
    <svg className={lleno ? 'corazon lleno' : 'corazon vacio'} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21s-7.5-4.6-10-9.3C.3 8.2 2.3 4 6.3 4c2.2 0 3.9 1.3 5.7 3.4C13.8 5.3 15.5 4 17.7 4c4 0 6 4.2 4.3 7.7C19.5 16.4 12 21 12 21z" />
    </svg>
  )
}

export default function Vidas({ vidas, maximo = 3 }) {
  const total = Math.max(maximo, vidas)
  const corazones = []
  for (let i = 0; i < total; i++) {
    corazones.push(<Corazon key={i} lleno={i < vidas} />)
  }
  return (
    <span className="vidas" aria-label={`${vidas} vidas`} title={`${vidas} vidas`}>
      {corazones}
    </span>
  )
}
