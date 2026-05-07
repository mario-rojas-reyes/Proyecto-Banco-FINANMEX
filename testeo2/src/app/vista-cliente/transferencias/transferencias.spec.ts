import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs'; // Necesario para simular respuestas de ApiService
import { ApiService } from '../../services/api.service'; // Asegúrate que la ruta sea correcta
import { Transferencias } from './transferencias';

// Simulación (mock) de ApiService
const mockApiService = {
  getDashboardData: () => of({ 
    nombreCompleto: 'Usuario de Prueba', 
    saldo: '15829.50' 
  })
};

// Simulación (mock) de Router
const mockRouter = {
  navigate: jasmine.createSpy('navigate')
};

describe('Transferencias', () => {
  let component: Transferencias;
  let fixture: ComponentFixture<Transferencias>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Transferencias],
      // ✅ AÑADIDO: Proveedores para los servicios inyectados
      providers: [
        { provide: ApiService, useValue: mockApiService },
        { provide: Router, useValue: mockRouter }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Transferencias);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});