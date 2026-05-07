import { Component } from '@angular/core';
import { ApiService } from '../services/api.service';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';

// 👇 Ionic
import {
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle
} from '@ionic/angular/standalone';

@Component({
  selector: 'app-crear-cuenta',
  standalone: true,
  templateUrl: './crear-cuenta.html',
  styleUrls: ['./crear-cuenta.css'],
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    // Ionic
    IonContent,
    IonHeader,
    IonToolbar,
    IonTitle
  ]
})
export class CrearCuenta {
  formData: any = {
    nombre: '',
    apellidoPaterno: '',
    apellidoMaterno: '',
    email: '',
    telefono: '',
    password: '',
    confirmPassword: '',
    nacimiento: '',
    curp: ''
  };

  files: { [key: string]: File } = {};

  constructor(
    private apiService: ApiService,
    private router: Router
  ) {}

  onFileChange(event: any, field: string) {
    if (event.target.files && event.target.files.length > 0) {
      this.files[field] = event.target.files[0];
    }
  }

  onSubmit() {
    if (this.formData.password !== this.formData.confirmPassword) {
      alert('Las contraseñas no coinciden');
      return;
    }

    const formDataToSend = new FormData();

    Object.keys(this.formData).forEach(key => {
      if (key !== 'confirmPassword') {
        formDataToSend.append(key, this.formData[key]);
      }
    });

    if (this.files['ine']) {
      formDataToSend.append('ine', this.files['ine']);
    }
    if (this.files['domicilio']) {
      formDataToSend.append('domicilio', this.files['domicilio']);
    }

    this.apiService.createCliente(formDataToSend).subscribe({
      next: (res: any) => {
        if (res.success) {
          alert('Usuario creado correctamente');
          this.router.navigate(['/login']);
        } else {
          alert('Error al registrar usuario. Intenta de nuevo.');
          this.router.navigate(['/crear-cuenta']);
        }
      },
      error: (err) => {
        console.error('Error en registro:', err);
        alert('Ocurrió un error en el servidor');
      }
    });
  }
}
