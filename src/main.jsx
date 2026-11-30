import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import Ingreso from './vistas/Ingreso.jsx'
import PantallaGeneral from './vistas/PantallaGeneral.jsx'
import VistaEquipo from './vistas/VistaEquipo.jsx'
import PanelAdmin from './vistas/PanelAdmin.jsx'
import VistaMesa from './vistas/VistaMesa.jsx'
import VistaQr from './vistas/VistaQr.jsx'
import './estilos.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HashRouter>
      <Routes>
        <Route path="/" element={<Ingreso />} />
        <Route path="/pantalla" element={<PantallaGeneral />} />
        <Route path="/equipo" element={<VistaEquipo />} />
        <Route path="/admin" element={<PanelAdmin />} />
        <Route path="/mesa" element={<VistaMesa />} />
        <Route path="/qr" element={<VistaQr />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  </React.StrictMode>,
)
