import { Injectable, NgZone } from '@angular/core';
import { Router } from '@angular/router';

@Injectable({ providedIn: 'root' })
export class AutoLogoutService {
  private timeoutId: any;
  private readonly TIMEOUT = 60000; // 1 Minuto (60,000 ms)

  constructor(private router: Router, private ngZone: NgZone) {
    this.initListener();
    this.resetTimer();
  }

  initListener() {
    // Reiniciar timer si el usuario toca la pantalla
    document.body.addEventListener('click', () => this.resetTimer());
    document.body.addEventListener('touchstart', () => this.resetTimer());
    document.body.addEventListener('keypress', () => this.resetTimer());
  }

  resetTimer() {
    clearTimeout(this.timeoutId);
    // Solo contar si hay sesión iniciada
    if (localStorage.getItem('token')) {
      this.ngZone.runOutsideAngular(() => {
        this.timeoutId = setTimeout(() => {
          this.ngZone.run(() => this.logout());
        }, this.TIMEOUT);
      });
    }
  }

  logout() {
    console.log('Cerrando sesión por inactividad...');
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    localStorage.removeItem('userId');
    this.router.navigate(['/login']);
  }
}