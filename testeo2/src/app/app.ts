import { HttpClientModule } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { IonApp, IonRouterOutlet } from '@ionic/angular/standalone';
// Importar el servicio
import { AutoLogoutService } from './services/auto-logout'; 

@Component({
  selector: 'app-root',
  standalone: true,
  templateUrl: './app.html',
  styleUrl: './app.css',
  imports: [
    RouterOutlet,
    HttpClientModule,
    IonApp,
    IonRouterOutlet
  ]
})
export class App {
  protected readonly title = signal('testeo2');

  // Al inyectarlo aquí, el servicio se crea y empieza a vigilar
  constructor(private autoLogout: AutoLogoutService) {}
}