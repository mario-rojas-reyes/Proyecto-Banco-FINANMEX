import { ComponentFixture, TestBed } from '@angular/core/testing';

import { OperacionesBancarias } from './operaciones-bancarias';

describe('OperacionesBancarias', () => {
  let component: OperacionesBancarias;
  let fixture: ComponentFixture<OperacionesBancarias>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [OperacionesBancarias]
    })
    .compileComponents();

    fixture = TestBed.createComponent(OperacionesBancarias);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
