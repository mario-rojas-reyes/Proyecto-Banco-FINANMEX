import { Component, OnInit, ChangeDetectorRef } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule, DatePipe } from '@angular/common'; // <-- AÑADIR DatePipe
import { ApiService } from '../services/api.service';
import {
  IonContent,
  IonHeader,
  IonToolbar,
  IonTitle
} from '@ionic/angular/standalone';

@Component({
  selector: 'app-vista-ejecutivo',
  standalone: true,
  imports: [CommonModule, DatePipe,
    IonContent,
    IonHeader,
    IonToolbar,
    IonTitle
  ], // <-- AÑADIR DatePipe
  templateUrl: './vista-ejecutivo.html',
  styleUrls: ['./vista-ejecutivo.css']
})
export class VistaEjecutivo implements OnInit {

  userName: string = 'Cargando...';
  actividadReciente: any[] = []; // <-- AÑADIR array para la actividad
  loadingActividad = true; // <-- AÑADIR estado de carga

  constructor(
    private apiService: ApiService, 
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    const token = localStorage.getItem('token');
    if (token) {
      const userId = token.split('-').pop();
      if (userId) {
        // Cargar datos del empleado
        this.apiService.getEmployeeData(userId).subscribe({
          next: (data) => {
            this.userName = data.nombre;
            this.cdr.detectChanges();
          },
          error: (err) => {
            console.error('Error al cargar datos del ejecutivo', err);
            this.userName = 'Ejecutivo';
            this.cdr.detectChanges();
          }
        });

        // --- AÑADIR ESTA LLAMADA ---
        this.cargarActividadReciente();

      }
    } else {
      this.router.navigate(['/login']);
    }
  }

  // --- AÑADIR ESTA NUEVA FUNCIÓN ---
  cargarActividadReciente(): void {
    this.loadingActividad = true;
    this.apiService.getActividadReciente().subscribe({
      next: (res) => {
        if (res.success) {
          this.actividadReciente = res.actividad;
        }
        this.loadingActividad = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Error al cargar actividad reciente', err);
        this.loadingActividad = false;
        this.cdr.detectChanges();
      }
    });
  }

  onOpcionesClick(): void {
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    this.router.navigate(['/login']);
  }

  onAutorizarClick(): void {
    this.router.navigate(['/autorizar-solicitudes']);
  }
}