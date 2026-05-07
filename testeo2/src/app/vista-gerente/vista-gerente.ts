import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../services/api.service';
import { CommonModule } from '@angular/common';
import {
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle
} from '@ionic/angular/standalone';

@Component({
  selector: 'app-vista-gerente',
  standalone: true,
  imports: [CommonModule, IonContent, IonHeader, IonToolbar, IonTitle],
  templateUrl: './vista-gerente.html',
  styleUrls: ['./vista-gerente.css']
})
export class VistaGerente implements OnInit { 
  
  userName: string = 'Cargando...';

  constructor(
    private apiService: ApiService, 
    private router: Router,
    private cdr: ChangeDetectorRef // Inyectar ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    const token = localStorage.getItem('token');
    if (token) {
      const userId = token.split('-').pop();
      if (userId) {
        this.apiService.getEmployeeData(userId).subscribe({
          next: (data) => {
            this.userName = data.nombre;
            this.cdr.detectChanges(); // Forzar actualización de la vista
          },
          error: (err) => {
            console.error('Error al cargar datos del gerente', err);
            this.userName = 'Gerente';
            this.cdr.detectChanges(); // Forzar actualización en caso de error
          }
        });
      }
    } else {
      this.router.navigate(['/login']);
    }
  }

  onOpcionesClick(): void {
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    this.router.navigate(['/login']);
  }

  onOperacionesBancariasClick(): void {
    this.router.navigate(['/operaciones-bancarias']);
  }
}