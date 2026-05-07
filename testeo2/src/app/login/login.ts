import { Component, ChangeDetectorRef, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { ApiService } from '../services/api.service';
import { Router, RouterLink } from '@angular/router';

// --- PLUGINS ---
import { Preferences } from '@capacitor/preferences';
import { NativeBiometric } from 'capacitor-native-biometric';

// --- IONIC ---
import {
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonIcon
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { fingerPrintOutline } from 'ionicons/icons';

@Component({
  selector: 'app-login',
  standalone: true,
  templateUrl: './login.html',
  styleUrls: ['./login.css'],
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    IonContent,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonIcon
  ]
})
export class Login implements OnInit {
  email: string = '';
  password: string = '';
  loginError: string = '';
  biometricAvailable: boolean = false;

  constructor(
    private apiService: ApiService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {
    addIcons({ fingerPrintOutline });
  }

  async ngOnInit() {
    // Verificar si el celular tiene huella disponible
    try {
      const result = await NativeBiometric.isAvailable();
      this.biometricAvailable = result.isAvailable;
    } catch (e) {
      this.biometricAvailable = false;
    }
  }

  // --- LÓGICA HUELLA ---
  async loginWithBiometrics() {
    try {
      // 1. Buscar credenciales guardadas
      const savedEmail = await Preferences.get({ key: 'user_email' });
      const savedPass = await Preferences.get({ key: 'user_pass' });

      if (!savedEmail.value || !savedPass.value) {
        this.loginError = 'Inicia sesión manualmente primero para activar la huella.';
        this.cdr.detectChanges();
        return;
      }

      // 2. Pedir Huella
      await NativeBiometric.verifyIdentity({
        reason: 'Usa tu huella para entrar',
        title: 'Autenticación',
        subtitle: '',
        description: ''
      });

      // 3. Si pasa, rellenar y entrar
      this.email = savedEmail.value;
      this.password = savedPass.value;
      this.onLogin();

    } catch (error) {
      console.log('Error biometría', error);
    }
  }

  // --- LOGIN NORMAL ---
  onLogin() {
    this.loginError = '';
    if (!this.email || !this.password) {
      this.loginError = 'Datos incompletos.';
      return;
    }

    this.apiService.login(this.email, this.password).subscribe({
      next: async (res) => {
        if (res.success && res.token) {
          
          // GUARDAR CREDENCIALES PARA HUELLA
          await Preferences.set({ key: 'user_email', value: this.email });
          await Preferences.set({ key: 'user_pass', value: this.password });

          localStorage.setItem('token', res.token);
          localStorage.setItem('role', res.user.role);
          if(res.user.id) localStorage.setItem('userId', res.user.id.toString());

          // Redirección
          switch (res.user.role) {
            case 'Cliente': this.router.navigate(['/vista-cliente']); break;
            case 'Administrador': this.router.navigate(['/vista-ejecutivo']); break;
            case 'Gerente': this.router.navigate(['/vista-gerente']); break;
            default:
              this.loginError = 'Rol desconocido';
              localStorage.clear();
          }
        } else {
          this.loginError = res.message || 'Error de credenciales.';
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error(err);
        this.loginError = 'Error al conectar con el servidor.';
        this.cdr.detectChanges();
      }
    });
  }
}