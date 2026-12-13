import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MsalService } from '@azure/msal-angular';
import { vi } from 'vitest';

import { App } from './app';

describe('App', () => {

  let msalMock: any;

  beforeEach(async () => {

    msalMock = {
      instance: {
        initialize: vi.fn().mockResolvedValue(undefined),
        handleRedirectPromise: vi.fn().mockResolvedValue(null),
        getAllAccounts: vi.fn().mockReturnValue([]),
        getActiveAccount: vi.fn().mockReturnValue(null),
        setActiveAccount: vi.fn()
      },
      acquireTokenSilent: vi.fn(),
      logoutRedirect: vi.fn()
    };

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        {
          provide: MsalService,
          useValue: msalMock
        }
      ]
    }).compileComponents();

  });

  it('should create the app', () => {

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.componentInstance).toBeTruthy();

  });

  it('should initialize the application', async () => {

    const fixture = TestBed.createComponent(App);

    fixture.detectChanges();

    // Esperar a que termine el arranque asincrono de ngOnInit.
    await vi.waitFor(() => {
      expect(fixture.componentInstance.initialized).toBe(true);
    });

    expect(msalMock.instance.initialize).toHaveBeenCalled();

  });

});