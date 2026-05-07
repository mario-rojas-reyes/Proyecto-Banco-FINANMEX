import { Routes } from '@angular/router';
import { Login } from './login/login';
import { PedirPrestamo } from './vista-cliente/pedir-prestamo/pedir-prestamo';
import { VistaCliente } from './vista-cliente/vista-cliente';
import { CrearCuenta } from "./crear-cuenta/crear-cuenta";
import { VistaEjecutivo } from "./vista-ejecutivo/vista-ejecutivo";
import { SolicitarCredito } from "./vista-cliente/solicitar-credito/solicitar-credito";
import { VistaGerente } from "./vista-gerente/vista-gerente";
import { TestUsuarios } from "./test-usuarios/test-usuarios";
import { AuthRoleGuard } from './services/auth-role.guard';
import { Transferencias } from "./vista-cliente/transferencias/transferencias";
import { Consultas } from "./vista-cliente/consultas/consultas";
// <-- NUEVOS IMPORTS -->
import { RecuperarContrasena } from './recuperar-contrasena/recuperar-contrasena';
import { RestablecerContrasena } from './restablecer-contrasena/restablecer-contrasena';
import { OperacionesBancarias } from './vista-gerente/operaciones-bancarias/operaciones-bancarias';
import { Depositar } from './vista-cliente/depositar/depositar';
import { AutorizarSolicitudes } from './vista-ejecutivo/autorizar-solicitudes/autorizar-solicitudes';



export const routes: Routes = [
  // Redirección inicial y rutas públicas
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'login', component: Login },
  { path: 'crear-cuenta', component: CrearCuenta },
  { path: 'recuperar-contrasena', component: RecuperarContrasena },
  { path: 'restablecer-contrasena', component: RestablecerContrasena }, // Token irá como queryParam
  { path: 'operaciones-bancarias', component: OperacionesBancarias, canActivate: [AuthRoleGuard],
    data: { role: 'Gerente' }},
  {
    path: 'vista-cliente',
    component: VistaCliente,
    canActivate: [AuthRoleGuard],
    data: { role: 'Cliente' }
  },
  {
    path: 'pedir-prestamo',
    component: PedirPrestamo,
    canActivate: [AuthRoleGuard],
    data: { role: 'Cliente' }
  },
  {
    path: 'solicitar-credito',
    component: SolicitarCredito,
    canActivate: [AuthRoleGuard],
    data: { role: 'Cliente' }
  },
    {
    path: 'cliente-transferencia',
    component: Transferencias,
    canActivate: [AuthRoleGuard],
    data: {role: 'Cliente'}
  },
  {
    path: 'cliente-depositar',
    component: Depositar,
    canActivate: [AuthRoleGuard],
    data: {role: 'Cliente'}
  },
  {
    path: 'cliente-consulta',
    component: Consultas,
    canActivate: [AuthRoleGuard],
    data: {role: 'Cliente'}
  },

  // Ejecutivo/Administrador
  {
    path: 'vista-ejecutivo',
    component: VistaEjecutivo,
    canActivate: [AuthRoleGuard],
    data: { role: 'Administrador' } 
  },

  // Gerente
  {
    path: 'vista-gerente',
    component: VistaGerente,
    canActivate: [AuthRoleGuard],
    data: { role: 'Gerente'} 
  },

  {
    path: 'autorizar-solicitudes',
    component: AutorizarSolicitudes,
    canActivate: [AuthRoleGuard],
    data: { role: 'Administrador' }
  },

  // Ruta de prueba (si aún la necesitas)
  { path: 'test-usuarios', component: TestUsuarios },

];
