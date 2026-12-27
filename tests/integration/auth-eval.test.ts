import request from 'supertest';
import { createApp } from '../../services/api/src/app';
import { createInMemoryPrisma } from '../helpers/in-memory-prisma';

describe('Auth, Profile & Mandatory Eval Token Contract', () => {
  const db = createInMemoryPrisma(true);
  const app = createApp(db);

  test('POST /api/eval/token creates isolated user and returns { token } matching exact contract', async () => {
    const res1 = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanuts'], city: 'Kolkata', budget: 500 });

    expect(res1.status).toBe(200);
    expect(typeof res1.body.token).toBe('string');
    expect(Object.keys(res1.body)).toEqual(['token']);

    const profileRes = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${res1.body.token}`);

    expect(profileRes.status).toBe(200);
    expect(profileRes.body.diet).toBe('veg');
    expect(profileRes.body.allergens).toEqual(['peanut']);
    expect(profileRes.body.city).toBe('Kolkata');
    expect(profileRes.body.budget).toBe(500);

    // Every eval request creates a fresh distinct user
    const res2 = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'jain', allergens: ['gluten'], city: 'Mumbai' });
    const profile2 = await request(app)
      .get('/api/profile')
      .set('Authorization', `Bearer ${res2.body.token}`);
    expect(profile2.body.userId).not.toBe(profileRes.body.userId);
  });

  test('signup, login, profile update, and strict 401 protection with opaque Bearer tokens', async () => {
    const noAuth = await request(app).get('/api/profile');
    expect(noAuth.status).toBe(401);

    const badToken = await request(app)
      .get('/api/profile')
      .set('Authorization', 'Bearer twg_invalid_token_123');
    expect(badToken.status).toBe(401);

    const signup = await request(app).post('/api/auth/signup').send({
      email: 'alice@example.com',
      password: 'StrongPassword123!',
      name: 'Alice',
      diet: 'eggetarian',
      allergens: ['dairy'],
      city: 'Bengaluru',
      budget: 600,
    });
    expect(signup.status).toBe(201);
    expect(signup.body.user.diet).toBe('eggetarian');

    const login = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'StrongPassword123!',
    });
    expect(login.status).toBe(200);

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'WrongPassword!',
    });
    expect(badLogin.status).toBe(401);

    const updated = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${login.body.token}`)
      .send({ diet: 'veg', allergens: ['peanut', 'dairy'] });
    expect(updated.status).toBe(200);
    expect(updated.body.diet).toBe('veg');
    expect(updated.body.allergens).toEqual(['dairy', 'peanut']);
  });
});
